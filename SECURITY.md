# Security Policy

## Local-First Privacy Model

- **ColorMemo** stores recipes, uploaded screenshots, and drafts locally in your browser's `IndexedDB` and `localStorage`.
- Optional AI Vision API keys (BYOK) are saved solely in `localStorage` on your own device and sent only to the provider endpoint you explicitly configure.
- The built-in `/api/parse-social-note` dev/preview middleware restricts fetches to allowlisted public note/image hostnames (`xhslink.com`, `xiaohongshu.com`, `douyin.com`, `iesdouyin.com` and their CDN image domains) with bounded response sizes and redirect checks.

## Reporting a Vulnerability

If you discover a security vulnerability (for example, SSRF bypass in the note proxy middleware, XSS in imported backup parsing, or unsafe URL handling):

1. Please **do not** open a public issue with exploit details.
2. Contact the maintainers privately via GitHub Security Advisories (or open a minimal placeholder report requesting a private channel).
3. Include steps to reproduce and the affected file(s) so we can verify and patch it promptly.
