import mysql from 'mysql2/promise';
import type { Connection, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const BASELINE_FILES: string[] = [
  '001_create_goals.sql',
  '002_add_unique_goal_name.sql',
  '003_create_users.sql',
];

interface MigrationRow extends RowDataPacket {
  filename: string;
  checksum: string;
  status: 'running' | 'applied';
}

interface MigrationLockRow extends RowDataPacket {
  acquired: number | null;
}

interface MigrationReleaseRow extends RowDataPacket {
  released: number | null;
}

interface PendingMigration {
  filename: string;
  content: string;
  checksum: string;
}

interface TableRow extends RowDataPacket {
  table_name: string;
}

function getMigrationLockName(database: string): string {
  const lockName = `${database}_migration`;

  if (lockName.length > 64) {
    throw new Error('Migration 잠금 이름은 64글자를 초과할 수 없습니다.');
  }

  return lockName;
}

async function connectDatabase() {
  const host = process.env.DB_HOST ?? 'localhost';
  const port = Number(process.env.DB_PORT ?? '3306');
  const user = process.env.MIGRATION_DB_USER;
  const password = process.env.MIGRATION_DB_PASSWORD;
  const database = process.env.DB_NAME;

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('유효한 port가 설정되지 않았습니다.');
  }

  if (!user) {
    throw new Error('MIGRATION_DB_USER가 설정되지 않았습니다.');
  }

  if (!password) {
    throw new Error('MIGRATION_DB_PASSWORD가 설정되지 않았습니다.');
  }

  if (!database) {
    throw new Error('DB_NAME이 설정되지 않았습니다.');
  }

  return mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
  });
}

async function initializeMigrationTable(
  connection: Connection,
): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INT PRIMARY KEY AUTO_INCREMENT,
      filename VARCHAR(255) NOT NULL UNIQUE,
      checksum CHAR(64) NOT NULL,
      status ENUM('running', 'applied') NOT NULL,
      applied_at DATETIME DEFAULT NULL
    ) ENGINE=InnoDB;
  `);
}
async function acquireMigrationLock(
  connection: Connection,
  lockName: string,
): Promise<void> {
  // 1. 잠금 획득 SQL 실행 및 rows 추출
  const [rows] = await connection.query<MigrationLockRow[]>(
    `SELECT GET_LOCK( ? , 10) AS acquired;`,
    [lockName],
  );
  // 2. 잠금 획득 결과 확인
  const acquired = rows[0]?.acquired;
  // 3. 잠금 획득 실패 시 오류 발생
  if (acquired !== 1) {
    throw new Error('Migration 잠금을 획득하지 못했습니다.');
  }
}

async function releaseMigrationLock(
  connection: Connection,
  lockName: string,
): Promise<void> {
  // 1. 잠금 해제 SQL 실행 및 rows 추출
  const [rows] = await connection.query<MigrationReleaseRow[]>(
    `SELECT RELEASE_LOCK(?) AS released;`,
    [lockName],
  );
  // 2. 잠금 해제 결과 확인
  const released = rows[0]?.released;
  // 3. 잠금 해제 실패 시 오류 발생
  if (released !== 1) {
    throw new Error('Migration 잠금 해제에 실패했습니다.');
  }
}

async function getMigrationFiles(): Promise<string[]> {
  const files = await readdir('./migrations');

  // sql 파일만 필터링
  return files
    .filter((file) => {
      return file.endsWith('.sql');
    })
    .sort();
}

async function readMigrationFile(filename: string): Promise<string> {
  const filePath = `./migrations/${filename}`;
  const content = await readFile(filePath, 'utf-8');

  return content;
}

function generateChecksum(content: string): string {
  const result = createHash('sha256').update(content).digest('hex');

  return result;
}

async function getAppliedMigrations(
  connection: Connection,
): Promise<Map<string, string>> {
  //1. SQL 실행 및 rows 추출
  const [rows] = await connection.query<MigrationRow[]>(
    `SELECT filename, checksum, status FROM schema_migrations;`,
  );

  // 2. 빈 Map 생성
  const migrations = new Map<string, string>();

  // 3. 조회한 데이터를 하나씩 가져오기
  for (const row of rows) {
    if (row.status !== 'applied') {
      throw new Error(`완료되지 않은 Migration이 존재합니다: ${row.filename}`);
    }

    migrations.set(row.filename, row.checksum);
  }

  //4. migrations 반환
  return migrations;
}

function validateMigration(
  filename: string,
  checksum: string,
  appliedMigrations: Map<string, string>,
): void {
  // 1. DB에 저장된 checksum 조회
  const appliedChecksum = appliedMigrations.get(filename);
  // 2. checksum 비교 및 오류 처리
  if (appliedChecksum !== checksum && appliedChecksum !== undefined) {
    throw new Error(
      `이미 적용된 Migration 파일이 변경되었습니다 : ${filename}`,
    );
  }
}

function validateMissingMigrations(
  files: string[],
  appliedMigrations: Map<string, string>,
): void {
  for (const filename of appliedMigrations.keys()) {
    if (!files.includes(filename)) {
      throw new Error(
        `이미 적용된 Migration 파일이 삭제되었습니다. ${filename}`,
      );
    }
  }
}

async function executeMigration(
  filename: string,
  checksum: string,
  content: string,
  connection: Connection,
): Promise<void> {
  //2. Migration 실행 이력 저장
  await connection.query(
    `INSERT INTO schema_migrations (filename, checksum, status) VALUES (?, ?, ?);`,
    [filename, checksum, 'running'],
  );
  //1. Migration SQL 실행
  await connection.query(content);

  const [result] = await connection.query<ResultSetHeader>(
    `UPDATE schema_migrations SET status = ?, applied_at = CURRENT_TIMESTAMP WHERE filename = ?;`,
    ['applied', filename],
  );

  if (result.affectedRows !== 1) {
    throw new Error(`Migration 실행 완료 기록에 실패했습니다: ${filename}`);
  }
}

async function getPendingMigrations(
  connection: Connection,
): Promise<PendingMigration[]> {
  // 3. Migration 파일 목록 조회
  const files = await getMigrationFiles();

  // 4. 기존 Migration 실행 이력 조회
  const appliedMigrations = await getAppliedMigrations(connection);

  validateMissingMigrations(files, appliedMigrations);

  // 실행 대기 중인 Migration을 저장할 빈 배열
  const pendingMigrations: PendingMigration[] = [];

  // 5. Migration 파일 순회 및 검증
  for (const filename of files) {
    // 5-1. SQL 파일 내용 읽기
    const content = await readMigrationFile(filename);

    // 5-2. Checksum 생성
    const checksum = generateChecksum(content);

    // 5-3. Migration 검증
    validateMigration(filename, checksum, appliedMigrations);

    if (!appliedMigrations.has(filename)) {
      pendingMigrations.push({
        filename,
        content,
        checksum,
      });
    }
  }

  return pendingMigrations;
}

async function executePendingMigrations(
  connection: Connection,
  pendingMigrations: PendingMigration[],
): Promise<void> {
  // 6. 미적용 Migration 순차 실행
  for (const migration of pendingMigrations) {
    await executeMigration(
      migration.filename,
      migration.checksum,
      migration.content,
      connection,
    );
  }
}

function getMigrationLockNameFromEnv(): string {
  const database = process.env.DB_NAME;
  if (!database) {
    throw new Error('DB_NAME이 설정되지 않았습니다.');
  }

  const lockName = getMigrationLockName(database);

  return lockName;
}

function isBaselineMode(): boolean {
  // process.argv에 --baseline이 포함되어 있는지 확인
  const args = process.argv;
  return args.includes('--baseline');
}

function validateBaselineFiles(files: string[]): void {
  // BASELINE_FILES 배열 순회
  for (const filename of BASELINE_FILES) {
    if (!files.includes(filename)) {
      throw new Error(`Baseline 대상 파일이 존재하지 않습니다: ${filename}`);
    }
  }
  // 각 파일이 files 배열에 존재하는지 확인
  // 존재하지 않으면 에러 발생
}

async function getExistingTables(connection: Connection): Promise<string[]> {
  //1. SQL 실행 및 rows 추출
  const [rows] = await connection.query<TableRow[]>(`
    SELECT TABLE_NAME AS table_name
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME <> 'schema_migrations';`);
  
  //2. 테이블 이름만 추출
  const tables = rows.map((row) => {
    return row.table_name;
  });

  return tables;
}

async function validateBaselineRequired(connection: Connection): Promise<void>{
  // 1. 기존 migration 실행 이력 조회
  const appliedMigrations = await getAppliedMigrations(connection);
  // 2. 기존 테이블 목록 조회
  const existingTables = await getExistingTables(connection);  
  // 3. Baseline 누락 여부 검증
  if (appliedMigrations.size === 0 && existingTables.length > 0){
    throw new Error('기존 테이블이 존재합니다. Baseline을 먼저 진행해야 합니다.')
  }
}

async function registerBaselineMigration(
  connection: Connection,
  filename: string,
  checksum: string,
): Promise<void> {
  await connection.query(
    `INSERT INTO schema_migrations
    (filename, checksum, status, applied_at)
VALUES (?, ?, ?, CURRENT_TIMESTAMP);`,
    [filename, checksum, 'applied'],
  );
}

async function baselineMigrations(connection: Connection): Promise<void> {
  // 1. Migration 파일 목록 조회
  const files = await getMigrationFiles();

  // 2. Baseline 대상 파일 존재 여부 검증
  validateBaselineFiles(files);

  // 3. 기존 Migration 실행 이력 검증
  const appliedMigrations = await getAppliedMigrations(connection);

  if (appliedMigrations.size > 0) {
    throw new Error('이미 Migration 실행 이력이 존재합니다.');
  }

  // 4. 트랜잭션 시작
  await connection.beginTransaction();

  try {
    // 5. Baseline 실행 이력 등록
    for (const filename of BASELINE_FILES) {
      const content = await readMigrationFile(filename);
      const checksum = generateChecksum(content);

      await registerBaselineMigration(connection, filename, checksum);
    }

    // 6. 모든 등록이 성공하면 변경 사항 확정
    await connection.commit();
  } catch (error) {
    // 7. 실패하면 변경 사항 취소
    await connection.rollback();
    throw error;
  }
}

async function main(): Promise<void> {
  const lockName = getMigrationLockNameFromEnv();

  // 1. DB 연결 생성
  const connection = await connectDatabase();

  try {
    // Migration 잠금 획득
    await acquireMigrationLock(connection, lockName);

    try {
      // 2. Migration 이력 초기화
      await initializeMigrationTable(connection);

      if (isBaselineMode()) {
        await baselineMigrations(connection);
      } else {
        await validateBaselineRequired(connection);
        const pendingMigrations = await getPendingMigrations(connection);
        await executePendingMigrations(connection, pendingMigrations);
      }
    } finally {
      // 7. Migration 잠금 해제
      await releaseMigrationLock(connection, lockName);
    }
  } finally {
    // 8. DB 연결 종료
    await connection.end();
  }
}

main().catch((error) => {
  // 1. 오류 메세지 출력
  console.error(error);
  // 2. 비정상 종료 코드 설정
  process.exitCode = 1;
});
