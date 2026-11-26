/** Test transport is reachable only from the named disposable fixture. */
export function isolatedResendBaseUrl() {
  const baseUrl = process.env.RESEND_TEST_BASE_URL;
  if (!baseUrl && process.env.IMADA_ISOLATED_EMAIL_QA !== "1") return undefined;
  if (baseUrl !== "http://127.0.0.1:39318" ||
      process.env.IMADA_ISOLATED_EMAIL_QA !== "1" ||
      process.env.IMADA_ISOLATED_QA !== "1" ||
      process.env.DATABASE_URL !== "mysql://fixture:fixture@127.0.0.1:33317/imada_qa_disposable" ||
      process.env.NEXTAUTH_URL !== "http://127.0.0.1:39261") {
    throw new Error("ISOLATED_EMAIL_TARGET_MISMATCH");
  }
  return baseUrl;
}
