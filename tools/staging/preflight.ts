import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Resend } from "resend";

type Service = "r2" | "email";
const service = process.argv[2] as Service;
const execute = process.argv.includes("--execute");
if (service !== "r2" && service !== "email") throw new Error("SERVICE_R2_OR_EMAIL_REQUIRED");
if (process.env.STAGING_PREFLIGHT_AUTHORIZED !== "YES") throw new Error("STAGING_AUTHORIZATION_REQUIRED");

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`MISSING_${name}`);
  return value;
}

async function r2() {
  const endpoint = required("STAGING_R2_ENDPOINT");
  const bucket = required("STAGING_R2_BUCKET");
  const account = required("STAGING_R2_ACCOUNT_ID");
  const accessKeyId = required("STAGING_R2_ACCESS_KEY_ID");
  const secretAccessKey = required("STAGING_R2_SECRET_ACCESS_KEY");
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.hostname !== `${account}.r2.cloudflarestorage.com`) {
    throw new Error("R2_STAGING_ENDPOINT_MISMATCH");
  }
  if (bucket !== required("STAGING_R2_APPROVED_BUCKET")) throw new Error("R2_BUCKET_NOT_APPROVED");
  if (!execute) return "R2_CONFIG_VALIDATED_ONLY";

  const client = new S3Client({ endpoint, region: "auto", forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey } });
  const key = `calendar-staging-preflight/${randomUUID()}.txt`;
  const body = Buffer.from("Calendar IMADA staging preflight\n");
  let uploaded = false;
  try {
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body,
      ContentType: "text/plain", Metadata: { purpose: "calendar-staging-preflight" } }));
    uploaded = true;
    const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    if (head.ContentLength !== body.length || head.ContentType !== "text/plain" ||
        head.Metadata?.purpose !== "calendar-staging-preflight") throw new Error("R2_METADATA_MISMATCH");
    const signed = await getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 60 });
    if (new URL(signed).hostname !== url.hostname) throw new Error("R2_SIGNED_URL_TARGET_MISMATCH");
    const signedResponse = await fetch(signed, { redirect: "error" });
    if (!signedResponse.ok || !Buffer.from(await signedResponse.arrayBuffer()).equals(body)) {
      throw new Error("R2_SIGNED_DOWNLOAD_MISMATCH");
    }
    const downloaded = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!downloaded.Body || !Buffer.from(await downloaded.Body.transformToByteArray()).equals(body)) {
      throw new Error("R2_DOWNLOAD_MISMATCH");
    }
    return "R2_UPLOAD_HEAD_DOWNLOAD_SIGNED_URL_PASS";
  } finally {
    if (uploaded) await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    client.destroy();
  }
}

async function email() {
  const apiKey = required("STAGING_RESEND_API_KEY");
  const from = required("STAGING_RESEND_FROM");
  const recipient = required("STAGING_TEST_RECIPIENT").toLowerCase();
  if (recipient !== required("STAGING_APPROVED_RECIPIENT").toLowerCase() ||
      !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recipient)) throw new Error("RECIPIENT_NOT_APPROVED");
  if (!execute) return "EMAIL_CONFIG_VALIDATED_ONLY";
  const resend = new Resend(apiKey);
  const result = await resend.emails.send({ from, to: [recipient], cc: [], bcc: [],
    subject: "[E2E CALENDAR IMADA] Preflight staging", text: "Prueba de entrega autorizada de staging." });
  if (result.error || !result.data?.id) throw new Error("RESEND_PROVIDER_REJECTED");
  return `RESEND_ACCEPTED ${result.data.id}`;
}

(service === "r2" ? r2() : email()).then((result) => process.stdout.write(`${result}\n`));
