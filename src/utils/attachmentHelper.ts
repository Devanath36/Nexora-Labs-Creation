const MAX_CLIENT_ATTACHMENT_BYTES = 4 * 1024 * 1024;

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/zip',
  'application/x-zip-compressed',
]);

export interface PreparedAttachment {
  fileName: string;
  mimeType: string;
  dataBase64: string;
  sizeBytes: number;
}

export async function prepareMessageAttachment(
  file: File
): Promise<PreparedAttachment> {
  if (file.size <= 0) {
    throw new Error('Selected file is empty.');
  }
  if (file.size > MAX_CLIENT_ATTACHMENT_BYTES) {
    throw new Error('File exceeds the 4 MB maximum attachment size.');
  }

  let mimeType = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';

  if (!mimeType) {
    if (ext === 'pdf') mimeType = 'application/pdf';
    else if (ext === 'png') mimeType = 'image/png';
    else if (ext === 'jpg' || ext === 'jpeg') mimeType = 'image/jpeg';
    else if (ext === 'webp') mimeType = 'image/webp';
    else if (ext === 'txt' || ext === 'md') mimeType = 'text/plain';
    else if (ext === 'csv') mimeType = 'text/csv';
    else if (ext === 'zip') mimeType = 'application/zip';
  }

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new Error(
      'Unsupported file type. Allowed formats: PDF, PNG, JPG, WEBP, TXT, CSV, ZIP.'
    );
  }

  const dataBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });

  return {
    fileName: file.name,
    mimeType,
    dataBase64,
    sizeBytes: file.size,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface PreparedQuotationPdf {
  fileName: string;
  mimeType: 'application/pdf';
  dataBase64: string;
  sizeBytes: number;
  bytes: Uint8Array;
}

export async function prepareQuotationPdfFile(
  file: File,
  maxPdfMb = 10
): Promise<PreparedQuotationPdf> {
  if (!file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Only .pdf files can be uploaded as a quotation.');
  }
  if (file.type && file.type.toLowerCase() !== 'application/pdf') {
    throw new Error(
      `Unsupported MIME type (${file.type}). Please select a valid .pdf file.`
    );
  }
  if (file.size <= 0) {
    throw new Error('Selected PDF file is empty.');
  }
  const maxBytes = Math.max(1, maxPdfMb) * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(`Quotation PDF exceeds the ${maxPdfMb} MB maximum limit.`);
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  if (
    bytes.length < 5 ||
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]) !==
      '%PDF-'
  ) {
    throw new Error(
      'Selected file does not have a valid %PDF- document signature.'
    );
  }

  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  const dataBase64 = btoa(binary);

  return {
    fileName: file.name,
    mimeType: 'application/pdf',
    dataBase64,
    sizeBytes: file.size,
    bytes,
  };
}

