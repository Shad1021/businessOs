import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export interface StorageAdapter {
  name: string;
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

/** Local disk storage (development / single-server). Keys are generated server-side, never from user input. */
class LocalStorage implements StorageAdapter {
  name = "local";
  private root = path.resolve(process.env.STORAGE_DIR || path.join(process.cwd(), "storage"));
  private resolve(key: string) {
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new Error("Invalid storage key.");
    return full;
  }
  async put(key: string, data: Buffer) {
    const full = this.resolve(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, data, { mode: 0o600 });
  }
  async get(key: string) {
    return readFile(this.resolve(key));
  }
  async remove(key: string) {
    await rm(this.resolve(key), { force: true });
  }
}

/** S3-compatible object storage (AWS S3, Cloudflare R2, MinIO, DigitalOcean Spaces) using SigV4 path-style requests. */
class S3Storage implements StorageAdapter {
  name = "s3";
  constructor(
    private endpoint: string,
    private bucket: string,
    private accessKey: string,
    private secretKey: string,
    private region: string,
  ) {}

  private async request(method: "PUT" | "GET" | "DELETE", key: string, body?: Buffer, contentType?: string) {
    const url = new URL(`${this.endpoint.replace(/\/$/, "")}/${this.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const date = amzDate.slice(0, 8);
    const payloadHash = createHash("sha256").update(body ?? Buffer.alloc(0)).digest("hex");
    const headers: Record<string, string> = { host: url.host, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate };
    if (contentType) headers["content-type"] = contentType;
    const signedHeaders = Object.keys(headers).sort().join(";");
    const canonical = [method, url.pathname, "", ...Object.keys(headers).sort().map((h) => `${h}:${headers[h]}`), "", signedHeaders, payloadHash].join("\n");
    const scope = `${date}/${this.region}/s3/aws4_request`;
    const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, createHash("sha256").update(canonical).digest("hex")].join("\n");
    const hmac = (k: Buffer | string, v: string) => createHmac("sha256", k).update(v).digest();
    const signingKey = hmac(hmac(hmac(hmac(`AWS4${this.secretKey}`, date), this.region), "s3"), "aws4_request");
    const signature = createHmac("sha256", signingKey).update(toSign).digest("hex");
    const authorization = `AWS4-HMAC-SHA256 Credential=${this.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    const { host: _host, ...sendHeaders } = headers;
    void _host;
    const res = await fetch(url, { method, headers: { ...sendHeaders, Authorization: authorization }, body: body ? new Uint8Array(body) : undefined });
    if (!res.ok && !(method === "DELETE" && res.status === 404)) throw new Error(`Object storage ${method} failed with status ${res.status}.`);
    return res;
  }
  async put(key: string, data: Buffer, contentType: string) {
    await this.request("PUT", key, data, contentType);
  }
  async get(key: string) {
    const res = await this.request("GET", key);
    return Buffer.from(await res.arrayBuffer());
  }
  async remove(key: string) {
    await this.request("DELETE", key);
  }
}

let adapter: StorageAdapter | null = null;
export function storage(): StorageAdapter {
  if (adapter) return adapter;
  const { OBJECT_STORAGE_ENDPOINT, OBJECT_STORAGE_BUCKET, OBJECT_STORAGE_ACCESS_KEY, OBJECT_STORAGE_SECRET_KEY } = process.env;
  adapter =
    OBJECT_STORAGE_ENDPOINT && OBJECT_STORAGE_BUCKET && OBJECT_STORAGE_ACCESS_KEY && OBJECT_STORAGE_SECRET_KEY
      ? new S3Storage(OBJECT_STORAGE_ENDPOINT, OBJECT_STORAGE_BUCKET, OBJECT_STORAGE_ACCESS_KEY, OBJECT_STORAGE_SECRET_KEY, process.env.OBJECT_STORAGE_REGION || "auto")
      : new LocalStorage();
  return adapter;
}
