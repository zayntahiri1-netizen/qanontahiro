#!/usr/bin/env python3
# =========================================================================
# قانون تاهيرو — معاينة الموقع والتطبيق على الويب في متصفح الهاتف قبل النشر (Termux أو أي حاسوب فيه Python 3)
#   تقدّم dist/site كما تقدّمه استضافة Firebase: الروابط النظيفة (privacy ← privacy.html)، وصفحة 404.html،
#   وأنواع الملفات الصحيحة (webp وwoff وwebmanifest)، ودون ذاكرة مؤقتة، فترى آخر بناء دائماً.
# الاستعمال (بعد python3 build.py):
#   python3 tools/preview.py          ← المنفذ 8080
#   python3 tools/preview.py 8090     ← منفذ آخر إن كان 8080 مشغولاً
# ثم افتح في متصفح الهاتف نفسه:  http://127.0.0.1:8080/  (التطبيق، في جذر الموقع منذ v8.17)  و  http://127.0.0.1:8080/about  (صفحة التعريف)
# المعاينة تتصل بالخادم الحقيقي (Supabase) كالنسخة المنشورة تماماً. وللإيقاف: Ctrl+C
# =========================================================================
import http.server
import os
import sys
import urllib.parse

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dist', 'site'))


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
        '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
        '.webp': 'image/webp', '.png': 'image/png', '.woff': 'font/woff', '.woff2': 'font/woff2',
        '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def send_head(self):
        # الروابط النظيفة كما في firebase.json (cleanUrls): /privacy يقدّم privacy.html
        u = urllib.parse.urlsplit(self.path)
        p = self.translate_path(u.path)
        if not os.path.exists(p) and not u.path.endswith('/') and os.path.isfile(p + '.html'):
            self.path = u.path + '.html' + ('?' + u.query if u.query else '')
            p += '.html'
        if not os.path.exists(p) and os.path.isfile(os.path.join(ROOT, '404.html')):
            self.send_response(404)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            body = open(os.path.join(ROOT, '404.html'), 'rb').read()
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 8080
    if not os.path.isfile(os.path.join(ROOT, 'index.html')) or not os.path.isfile(os.path.join(ROOT, 'about.html')):
        sys.exit('✗ لا بناء بعد: شغّل أولاً  python3 build.py')
    try:
        srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), Handler)
    except OSError:
        sys.exit(f'✗ المنفذ {port} مشغول: جرّب  python3 tools/preview.py {port + 10}')
    print('معاينة قانون تاهيرو — افتح في متصفح هذا الجهاز:')
    print(f'  التطبيق على الويب: http://127.0.0.1:{port}/')
    print(f'  صفحة التعريف:      http://127.0.0.1:{port}/about')
    print(f'  البنود والخصوصية:  http://127.0.0.1:{port}/terms  ·  http://127.0.0.1:{port}/privacy')
    print('  (يتصل بالخادم الحقيقي كالنسخة المنشورة؛ والإيقاف: Ctrl+C)')
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\n✓ أُوقفت المعاينة')


if __name__ == '__main__':
    main()
