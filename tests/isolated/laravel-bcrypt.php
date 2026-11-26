<?php

declare(strict_types=1);

require __DIR__ . '/vendor/autoload.php';

use Illuminate\Hashing\BcryptHasher;

$hasher = new BcryptHasher(['rounds' => 12, 'verify' => true, 'limit' => 72]);
$fixture = json_decode(stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR);
$hash = $fixture['hash'] ?? null;
if ($hash === null) {
    echo $hasher->make($fixture['password']);
    exit;
}
if (!$hasher->check($fixture['password'], $hash) ||
    $hasher->check('incorrect-synthetic-input', $hash) ||
    $hasher->needsRehash($hash)) {
    exit(1);
}
echo "Laravel BcryptHasher accepted the Node hash at cost 12\n";
