import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { EntityType } from '@volontariapp/contracts';
import { fetchWithTokenRetry, type TokenRefresher } from '../auth/token-retry.js';

/** En dessous, un fichier n'est pas une vraie photo (ancienne image de secours de 1x1 pixel). */
const MIN_PHOTO_BYTES = 2048;

export class MediaUploader {
  private readonly gatewayUrl: string;
  private readonly cacheDir: string;
  private isStorageAvailable = true;
  private tokenRefresher?: TokenRefresher;

  /** Renouvellement de session sur 401, partage avec l'ApiClient. */
  setTokenRefresher(refresher: TokenRefresher): void {
    this.tokenRefresher = refresher;
  }

  /**
   * @param uploadHeaders en-tetes ajoutes au seul depot presigne (Cloudflare Access devant le
   * stockage public) ; jamais envoyes a la gateway.
   */
  constructor(
    rawGatewayUrl: string,
    private readonly uploadHeaders: Readonly<Record<string, string>> = {},
  ) {
    const trimmed = rawGatewayUrl.replace(/\/+$/, '');
    this.gatewayUrl = trimmed.endsWith('/api/v1') ? trimmed : `${trimmed}/api/v1`;
    this.cacheDir = join(tmpdir(), 'volontariapp-traffic-simulator-images');
    try {
      if (!existsSync(this.cacheDir)) {
        mkdirSync(this.cacheDir, { recursive: true });
      }
    } catch {
      // Ignorer si déjà existant
    }
  }

  /**
   * Téléverse une photo vers MinIO via l'API Gateway et renvoie son fileId UUID.
   */
  async uploadImage(
    imageUrl: string,
    entityType: 'ENTITY_TYPE_EVENT_COVER' | 'ENTITY_TYPE_POST',
    accessToken: string,
  ): Promise<string | undefined> {
    if (!this.isStorageAvailable) {
      return undefined;
    }

    try {
      const buffer = await this.getImageBuffer(imageUrl);
      if (!buffer) {
        console.warn(`[MediaUploader] Photo source indisponible (${imageUrl}) : aucune image envoyee.`);
        return undefined;
      }

      // 1. Déclarer le fichier et obtenir l'URL présignée MinIO
      const { response: uploadUrlRes, token } = await fetchWithTokenRetry(
        (bearer) =>
          fetch(`${this.gatewayUrl}/storage/upload-url`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${bearer}`,
            },
            // La gateway valide l'enum numerique du contrat (EntityType), pas son nom
            body: JSON.stringify({
              entityType: EntityType[entityType],
              mimeType: 'image/jpeg',
              sizeBytes: buffer.length,
              isPublic: true,
            }),
          }),
        accessToken,
        this.tokenRefresher,
      );

      if (!uploadUrlRes.ok) {
        if (uploadUrlRes.status === 503) {
          this.isStorageAvailable = false;
        }
        console.warn(`[MediaUploader] upload-url refuse (${uploadUrlRes.status}) : ${(await uploadUrlRes.text()).slice(0, 200)}`);
        return undefined;
      }

      const uploadData = (await uploadUrlRes.json()) as {
        fileId: string;
        uploadUrl: string;
        uploadFields: Record<string, string>;
      };

      if (!uploadData.fileId || !uploadData.uploadUrl) {
        console.warn('[MediaUploader] upload-url sans fileId ni uploadUrl : image abandonnee.');
        return undefined;
      }

      // 2. Poster le binaire vers MinIO / S3 via multipart POST
      const formData = new FormData();
      for (const [key, value] of Object.entries(uploadData.uploadFields)) {
        formData.append(key, value);
      }
      formData.append(
        'file',
        new Blob([buffer], { type: 'image/jpeg' }),
        `${uploadData.fileId}.jpg`,
      );

      const s3Res = await fetch(uploadData.uploadUrl, {
        method: 'POST',
        body: formData,
        headers: { ...this.uploadHeaders },
      });

      if (!s3Res.ok && s3Res.status !== 204) {
        console.warn(`[MediaUploader] Depot du fichier refuse par le stockage (${s3Res.status}).`);
        return undefined;
      }

      // 3. Confirmer l'upload auprès de l'API Gateway
      const { response: confirmRes } = await fetchWithTokenRetry(
        (bearer) =>
          fetch(`${this.gatewayUrl}/storage/files/${uploadData.fileId}/confirm`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${bearer}`,
            },
          }),
        token,
        this.tokenRefresher,
      );

      if (!confirmRes.ok) {
        console.warn(`[MediaUploader] Confirmation refusee (${confirmRes.status}) pour ${uploadData.fileId}.`);
        return undefined;
      }

      return uploadData.fileId;
    } catch (err) {
      console.warn(`[MediaUploader] Erreur d'upload : ${err instanceof Error ? err.message : String(err)}`);
      return undefined;
    }
  }

  /** Photo reelle (cache disque, puis telechargement) ; undefined si elle est introuvable : jamais d'image factice. */
  private async getImageBuffer(imageUrl: string): Promise<Buffer | undefined> {
    const hash = createHash('md5').update(imageUrl).digest('hex');
    const cacheFile = join(this.cacheDir, `${hash}.jpg`);

    if (existsSync(cacheFile)) {
      try {
        const cached = readFileSync(cacheFile);
        if (cached.length >= MIN_PHOTO_BYTES) return cached;
      } catch {
        // En cas d'erreur de lecture de cache, continuer
      }
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(imageUrl, { signal: controller.signal });
      clearTimeout(timeout);

      if (res.ok) {
        const arrayBuf = await res.arrayBuffer();
        const buf = Buffer.from(arrayBuf);
        if (buf.length < MIN_PHOTO_BYTES) return undefined;
        try {
          writeFileSync(cacheFile, buf);
        } catch {
          // Ignorer
        }
        return buf;
      }
    } catch {
      // Echec reseau : pas d'image plutot qu'une image factice
    }
    return undefined;
  }
}

