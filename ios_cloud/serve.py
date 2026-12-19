"""Static cloud host for the iOS statement client.

Serves .well-known/apple-app-site-association with application/json,
which Universal Links require. --root lets the same code serve a built
dist/ directory for a local smoke test.
"""
import argparse
import http.server
import os
import socketserver

PORT = 8080
ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    root = ROOT

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=self.root, **kwargs)

    def guess_type(self, path):
        if path.endswith('apple-app-site-association'):
            return 'application/json'
        if path.endswith('.json'):
            return 'application/json'
        if path.endswith('.js'):
            return 'application/javascript'
        if path.endswith('.svg'):
            return 'image/svg+xml'
        return super().guess_type(path)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def log_message(self, fmt, *args):
        print('[http] ' + (fmt % args), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=PORT)
    parser.add_argument('--bind', default='0.0.0.0')
    parser.add_argument('--root', default=ROOT,
                        help='directory to serve (default: ios_cloud)')
    args = parser.parse_args()

    Handler.root = os.path.abspath(args.root)
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer((args.bind, args.port), Handler) as httpd:
        print('serving %s on %s:%d' % (Handler.root, args.bind, args.port), flush=True)
        httpd.serve_forever()


if __name__ == '__main__':
    main()
