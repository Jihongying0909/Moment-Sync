#!/usr/bin/env python3
"""Verify V1/V2 additive upgrades in fresh, uniquely named local MySQL test databases.
Usage: python3 scripts/verify-week2-migrations.py --socket /path/to/mysql.sock [--mysql /path/to/mysql] [--user root]
The caller controls credentials via mysql's MYSQL_PWD environment variable if needed.
Only databases created by this invocation are removed after successful verification.
"""
import argparse
import re
import subprocess
import uuid
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--socket', required=True)
parser.add_argument('--mysql', default='mysql')
parser.add_argument('--user', default='root')
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
command = [args.mysql, '--no-defaults', '--socket=' + args.socket, '--user=' + args.user, '--batch', '--skip-column-names']

def sql(statement, database=None):
    return subprocess.check_output(command + ([database] if database else []), input=statement.encode()).decode()

def without_database(statement):
    return re.sub(r'(?im)^USE .*?;', '', re.sub(r'(?is)CREATE DATABASE.*?;', '', statement))

for version, revision in [('v1', '8b8a390'), ('v2', '94a9302')]:
    database = 'moment_week2_test_upgrade_' + version + '_' + uuid.uuid4().hex[:12]
    sql('CREATE DATABASE ' + database)
    old = subprocess.check_output(['git', 'show', revision + ':database/schema.sql'], cwd=root).decode()
    sql(without_database(old), database)
    sql("INSERT INTO `user`(id,username,password_hash,nickname) VALUES(90001,'upgrade_keeper','preserve_hash','保留姓名'); "
        "INSERT INTO post(id,user_id,title,content) VALUES(90001,90001,'保留标题','保留正文'); "
        "INSERT INTO comment(id,post_id,user_id,content) VALUES(90001,90001,90001,'保留评论');", database)
    queries = ["SELECT id,username,password_hash,nickname FROM `user` WHERE id=90001",
               'SELECT id,user_id,title,content,created_at FROM post WHERE id=90001',
               'SELECT id,post_id,user_id,content,created_at FROM comment WHERE id=90001']
    before = [sql(query, database) for query in queries]
    upgrades = ['migrate_v1_to_v2.sql'] if version == 'v1' else ['migrate_week2_account.sql', 'migrate_week2_chat.sql']
    for name in upgrades + ['schema.sql', 'migrate_week2_post_memory.sql', 'migrate_week2_post_memory.sql']:
        sql(without_database((root / 'database' / name).read_text()), database)
    assert before == [sql(query, database) for query in queries], 'Original records changed'
    assert sql("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='post' AND column_name='circle_pinned'", database).strip() == '1'
    assert sql("SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND table_name='post' AND constraint_name='fk_post_circle'", database).strip() == '1'
    sql('DROP DATABASE ' + database)
    print(version + ': account, post and comment unchanged; repeated patch passed')
