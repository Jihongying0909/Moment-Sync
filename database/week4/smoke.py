"""演示环境登录及只读检查。仅登录使用 POST，不写入测试内容。"""
import collections
import http.client
import json
import os
import sys
from urllib.parse import urlsplit


def verify(condition, message):
    if not condition:
        raise RuntimeError(message)


def request(path, token=None, payload=None, image=False):
    connection = client(base.hostname, base.port, timeout=15)
    try:
        headers = {}
        if token:
            headers['Authorization'] = 'Bearer ' + token
        if payload is not None:
            headers['Content-Type'] = 'application/json'
        connection.request('POST' if payload is not None else 'GET', path,
                           json.dumps(payload) if payload is not None else None, headers)
        response = connection.getresponse()
        verify(response.status == 200, f'{path} HTTP {response.status}')
        if image:
            head = response.read(12)
            verify(response.getheader('Content-Type', '').split(';')[0] == 'image/webp'
                   and head[:4] == b'RIFF' and head[8:] == b'WEBP'
                   and int.from_bytes(head[4:8], 'little') == 4 + len(response.read()),
                   f'{path} WebP 类型或长度错误')
            return
        body = json.load(response)
        verify(body['code'] == 0, f"{path} code={body['code']}")
        return body['data']
    finally:
        connection.close()


def run():
    verify(request('/api/health')['database'] == 'UP', '数据库未就绪')
    print('PASS health')
    accounts = {}
    for name, key in [('student_a', 'STUDENT_A'), ('student_b', 'STUDENT_B'), ('admin_demo', 'ADMIN')]:
        admin = name == 'admin_demo'
        login = request('/api/admin/auth/login' if admin else '/api/auth/login',
                        payload={'username': name, 'password': os.environ[f'DEMO_{key}_PASSWORD']})
        verify(login['user']['username'] == name and login['token'] and
               login['user']['role'] == ('ADMIN' if admin else 'USER'), name)
        accounts[name] = login['token']
        print('PASS login', name)
    request('/api/admin/posts', accounts['admin_demo'])
    print('PASS admin/posts')
    for name in ('student_a', 'student_b'):
        token = accounts[name]
        verify(request('/api/users/me', token)['username'] == name, name)
        for path in ('friends', 'chats/conversations', 'notifications/unread-count',
                     'posts', 'posts/search', 'circles', 'buddies', 'social/similar-users',
                     'stories', 'memories/timeline', 'memories/capsules', 'memories/annual-report',
                     'memories/favorites', 'scenery/postcards/mine'):
            request('/api/' + path, token)
        print('PASS', name, 'profile and module reads')
    token = accounts['student_a']
    spots = request('/api/scenery/spots', token)['items']
    verify(collections.Counter(s['campus'] for s in spots) == {'YUEHAI': 12, 'LIHU': 8},
           '校区点位数量异常')
    paths = set()
    for spot in spots:
        path = spot['coverUrl']
        verify(path == '/uploads/scenery/' + spot['code'].lower() + '.webp'
               and path not in paths, '封面路径异常或重复')
        paths.add(path)
        request(path, image=True)
        detail = '/api/scenery/spots/' + spot['id']
        verify(request(detail, token)['code'] == spot['code'], '点位详情编码不匹配')
        request(detail + '/feed', token)
    print('PASS 20 spots, feeds and public WebP files')


if __name__ == '__main__':
    base = urlsplit(sys.argv[1] if len(sys.argv) == 2 else '')
    verify(base.hostname and base.username is None and not base.query and not base.fragment
           and base.path in ('', '/') and (base.scheme == 'https' or
           (base.scheme == 'http' and base.hostname in ('127.0.0.1', 'localhost', '::1'))),
           '请提供 HTTPS 服务根地址，或本机 HTTP 地址')
    client = http.client.HTTPSConnection if base.scheme == 'https' else http.client.HTTPConnection
    run()
