#!/usr/bin/env bash
# Week 4 演示库。仅 init-empty 和 prepare-buddy 会写入，不自动升级或覆盖已有库。
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd -P)
root=$(cd "$here/../.." && pwd -P)
: "${MYSQL_CNF:?请设置仓库外的 MySQL 客户端配置文件绝对路径}"
: "${DB_NAME:?请明确指定已创建的目标库名}"
[[ $MYSQL_CNF = /* && -f $MYSQL_CNF && $DB_NAME =~ ^[A-Za-z0-9_]+$ ]] || exit 2
case "$(printf '%s' "$DB_NAME" | tr '[:upper:]' '[:lower:]')" in
  mysql|information_schema|performance_schema|sys) echo '拒绝操作系统库' >&2; exit 2;;
esac
opts=(--defaults-file="$MYSQL_CNF" --default-character-set=utf8mb4)
sql() { mysql "${opts[@]}" --batch --skip-column-names --database="$DB_NAME" "$@"; }
# seed.sql 的 USE 在第一行，schema.sql 的 USE 在建库语句之后。
body() { awk '/^USE moment_sync;$/ {selected=1; next} selected' "$1"; }
# 演示库的表名必须和当前 schema 一致。仅比较数量无法发现错库或表被替换。
base_tables=$(awk '/^CREATE TABLE IF NOT EXISTS / {gsub(/`/, "", $6); print $6}' "$here/../schema.sql" | LC_ALL=C sort)
verify_tables() {
  local actual image_columns
  expected=$base_tables
  # CloudImageStore 仅在开启云图片时建表。对其他附加表仍严格拒绝。
  image_columns=$(sql -e "SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='moment_image_bytes' AND is_nullable='NO'
      AND ((column_name='asset_key' AND column_type='varchar(64)' AND character_set_name='ascii' AND column_key='PRI')
        OR (column_name='body' AND data_type='mediumblob')
        OR (column_name='created_at' AND data_type='timestamp'))")
  if [[ $image_columns == 3 ]]; then
    expected=$(printf '%s\n' "$base_tables" moment_image_bytes | LC_ALL=C sort)
  elif [[ ${REQUIRE_CLOUD_IMAGES:-0} == 1 ]]; then
    echo '云图片表不存在、不可见或结构不匹配，停止' >&2
    exit 1
  fi
  actual=$(sql -e "SELECT IF(engine='InnoDB', table_name, CONCAT('unsupported:', table_name))
                  FROM information_schema.tables WHERE table_schema=DATABASE()" | LC_ALL=C sort)
  if [[ -z $expected || "$actual" != "$expected" ]]; then
    echo '所选库的 InnoDB 表与 schema.sql 不一致，请核对实例、库名、表结构和读取权限' >&2
    exit 1
  fi
}
check() {
  verify_tables
  sql < "$here/check.sql" | awk -v mode="$1" '
    {print}
    $1=="FAIL" && $2=="comment_image_urls" {
      print "请核对 comment.image_urls（TEXT NULL、utf8mb4）。旧库缺列时先备份并验证恢复，再执行 database/week4_comment_images.sql。" > "/dev/stderr"
    }
    $1=="FAIL" || ($1=="WAIT" && mode=="check") {bad=1}
    $2=="bcrypt_accounts" {complete=1}
    END {exit (bad || !complete)}'
}
case "${1:-}" in
  init-empty)
    [[ ${2:-} == "$DB_NAME" ]] || { echo "用法：db.sh init-empty 目标库名（须与 DB_NAME 一致）" >&2; exit 2; }
    charset=$(sql -e 'SELECT @@character_set_database')
    [[ $charset == utf8mb4 ]] || { echo "请准备 utf8mb4 空库" >&2; exit 1; }
    count=$(sql -e 'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()')
    [[ $count == 0 ]] || { echo "目标库非空，停止初始化" >&2; exit 1; }
    # 两个原文件均以 USE moment_sync; 结束库选择部分。仅执行其后的表和数据语句。
    for file in "$here/../schema.sql" "$here/../seed.sql"; do
      [[ $(grep -c '^USE moment_sync;$' "$file") == 1 ]] || exit 1
      if body "$file" | grep -Ei '^[[:space:]]*(USE |CREATE DATABASE |DROP |TRUNCATE )'; then
        echo '检测到额外的库选择或破坏性语句，停止' >&2; exit 1
      fi
    done
    body "$here/../schema.sql" | sql --show-warnings
    { echo 'START TRANSACTION;'; body "$here/../seed.sql"; echo 'COMMIT;'; } | sql --show-warnings
    check init
    ;;
  check) check check ;;
  prepare-buddy)
    [[ ${2:-} == "$DB_NAME" ]] || { echo '用法：db.sh prepare-buddy 目标库名（须与 DB_NAME 一致）' >&2; exit 2; }
    verify_tables
    result=$(sql < "$here/prepare_buddy.sql")
    [[ -n $result ]] || { echo '未找到有效的 student_a、student_b 演示账号，未创建招募' >&2; exit 1; }
    printf '%s\n' "$result"
    ;;
  backup)
    : "${BACKUP_DIR:?请指定仓库外已存在的私有目录}"
    dest=$(cd "$BACKUP_DIR" && pwd -P)
    case "$dest/" in "$root/"*) echo '备份须放在仓库外' >&2; exit 2;; esac
    verify_tables
    objects=$(sql -e 'SELECT
      (SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema=DATABASE()) +
      (SELECT COUNT(*) FROM information_schema.routines WHERE routine_schema=DATABASE()) +
      (SELECT COUNT(*) FROM information_schema.events WHERE event_schema=DATABASE())')
    [[ $objects == 0 ]] || { echo '目标库有触发器、例程或事件，请改用包含这些对象的完整备份' >&2; exit 1; }
    out=$(mktemp -d "$dest/$DB_NAME-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
    # 不使用 --databases，不把 CREATE DATABASE 或 USE 写进备份，便于异库恢复验证。
    mysqldump "${opts[@]}" --single-transaction --quick --no-tablespaces --set-gtid-purged=OFF \
      --hex-blob --quote-names --skip-add-drop-table --skip-triggers "$DB_NAME" | gzip > "$out/data.sql.gz.part"
    cd "$out"
    # 同时检查压缩流和实际导出的建表语句，避免部分备份被标记为成功。
    dumped=$(gzip -dc data.sql.gz.part | awk -F'`' '/^CREATE TABLE `/ {print $2}' | LC_ALL=C sort)
    [[ "$dumped" == "$expected" ]] || { echo '备份文件中的表清单不完整' >&2; exit 1; }
    mv data.sql.gz.part data.sql.gz
    shasum -a 256 data.sql.gz > SHA256SUMS
    echo "$out"
    ;;
  *) echo '用法：db.sh init-empty 库名 | check | backup | prepare-buddy 库名' >&2; exit 2;;
esac
