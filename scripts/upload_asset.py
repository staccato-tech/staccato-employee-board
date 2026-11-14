#!/usr/bin/env python3
"""Upload a file (logo, graphic, etc.) to the Azure storage the board uses and print its public URL.

    uv run python scripts/upload_asset.py path/to/file.png               # -> assets/brand/file.png
    uv run python scripts/upload_asset.py path/to/file.png --folder misc  # -> assets/misc/file.png

Uses AZURE_STORAGE_CONTAINER, AZURE_STORAGE_CONTAINER_CONNECTION_STRING and AZURE_WEB_URL from .env.
Replaces a file already at the same path.
"""
import argparse, mimetypes, os, sys
from pathlib import Path
from azure.storage.blob import BlobServiceClient, ContentSettings
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('file')
    ap.add_argument('--folder', default='brand')
    o = ap.parse_args()
    load_dotenv(ROOT / '.env')
    src = Path(o.file).expanduser()
    if not src.is_file():
        sys.exit(f'Not found: {src}')
    name = f"assets/{o.folder.strip('/')}/{src.name}"
    try:
        with BlobServiceClient.from_connection_string(os.environ['AZURE_STORAGE_CONTAINER_CONNECTION_STRING']) as svc:
            blob = svc.get_container_client(os.environ['AZURE_STORAGE_CONTAINER']).get_blob_client(name)
            with src.open('rb') as f:
                blob.upload_blob(f, overwrite=True, content_settings=ContentSettings(
                    content_type=mimetypes.guess_type(src.name)[0] or 'application/octet-stream',
                    cache_control='public, max-age=86400'))
    except KeyError as k:
        sys.exit(f'Missing {k} in .env')
    except Exception as e:
        sys.exit(f'Upload failed ({type(e).__name__}); check the Azure settings in .env.')
    base = (os.getenv('AZURE_WEB_URL') or 'https://scprodmanfemployeewall.z21.web.core.windows.net').rstrip('/')
    print(f'Uploaded. URL:\n{base}/{name.replace(" ", "%20")}')

if __name__ == '__main__':
    main()
