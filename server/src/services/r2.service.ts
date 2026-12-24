import fs from "node:fs";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { env } from "../config/env";

export type R2MediaKind = "image" | "video";

const configuredValues = [
  env.R2_ACCOUNT_ID,
  env.R2_ACCESS_KEY_ID,
  env.R2_SECRET_ACCESS_KEY,
  env.R2_VIDEO_BUCKET_NAME,
  env.R2_IMAGE_BUCKET_NAME,
  env.R2_PUBLIC_URL,
];

export function isR2Enabled(): boolean {
  const count = configuredValues.filter(Boolean).length;

  if (count !== 0 && count !== configuredValues.length) {
    throw new Error("R2 configuration is incomplete. Check the R2 environment variables.");
  }

  if (
    count === configuredValues.length &&
    env.R2_IMAGE_BUCKET_NAME === env.R2_VIDEO_BUCKET_NAME
  ) {
    throw new Error("R2 image and video buckets must be different.");
  }

  return count === configuredValues.length;
}

let client: S3Client | undefined;

function getClient(): S3Client {
  if (!isR2Enabled()) {
    throw new Error("Cloud storage is not configured.");
  }

  if (!client) {
    client = new S3Client({
      region: "auto",
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID!,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }

  return client;
}

function getBucket(kind: R2MediaKind): string {
  if (!isR2Enabled()) {
    throw new Error("Cloud storage is not configured.");
  }

  return kind === "image"
    ? env.R2_IMAGE_BUCKET_NAME!
    : env.R2_VIDEO_BUCKET_NAME!;
}

function validateKey(key: string, kind: R2MediaKind): void {
  const expectedPrefix = kind === "image" ? "images/" : "videos/";

  if (
    !key.startsWith(expectedPrefix) ||
    key.startsWith("/") ||
    key.split("/").some((part) => !part || part === "." || part === "..") ||
    !/^[A-Za-z0-9._/-]+$/.test(key)
  ) {
    throw new Error("Invalid storage key.");
  }
}

export function getR2PublicUrl(key: string): string {
  validateKey(key, "image");

  if (!isR2Enabled()) {
    throw new Error("Cloud storage is not configured.");
  }

  return `${env.R2_PUBLIC_URL!.replace(/\/+$/, "")}/${key
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

/** Uploads a validated temporary file to its designated bucket. */
export async function uploadToR2(
  key: string,
  filePath: string,
  contentType: string,
  kind: R2MediaKind,
): Promise<void> {
  validateKey(key, kind);

  const uploader = new Upload({
    client: getClient(),
    params: {
      Bucket: getBucket(kind),
      Key: key,
      Body: fs.createReadStream(filePath),
      ContentType: contentType,
    },
    queueSize: 4,
    partSize: 8 * 1024 * 1024,
    leavePartsOnError: false,
  });

  await uploader.done();
}

/** Reads metadata from the selected bucket. */
export async function headR2Object(key: string, kind: R2MediaKind) {
  validateKey(key, kind);

  return getClient().send(
    new HeadObjectCommand({
      Bucket: getBucket(kind),
      Key: key,
    }),
  );
}

/** Retrieves an entire object or a specific byte range. */
export async function getR2Object(
  key: string,
  kind: R2MediaKind,
  range?: string,
) {
  validateKey(key, kind);

  return getClient().send(
    new GetObjectCommand({
      Bucket: getBucket(kind),
      Key: key,
      ...(range ? { Range: range } : {}),
    }),
  );
}

/** Deletes an object from its designated bucket. */
export async function deleteR2Object(
  key: string,
  kind: R2MediaKind,
): Promise<void> {
  validateKey(key, kind);

  await getClient().send(
    new DeleteObjectCommand({
      Bucket: getBucket(kind),
      Key: key,
    }),
  );
}
