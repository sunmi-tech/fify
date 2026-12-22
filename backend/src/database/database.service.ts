// DatabaseService의 역할 : 환경 변수 관리, Connection Pool 생성, 쿼리 실행, 생명주기 관리 
import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import mysql from 'mysql2/promise';
import type { Pool, QueryResult, FieldPacket, PoolConnection } from "mysql2/promise";

// configservice는 애플리케이션에서 필요한 환경 설정값을 조회할 수 있도록 NestJS가 제공하는 서비스 
@Injectable()
export class DatabaseService implements OnModuleDestroy {
    // pool 속성 선언하기 
    private readonly pool: Pool;

    constructor(private readonly configService: ConfigService){
        const host = this.configService.get<string>('DB_HOST', 'localhost');
        const port = Number(this.configService.get<string>('DB_PORT', '3306'));
        if (
            // 조건1. 정수가 아니다
            // 조건2. 1보다 작다
            // 조건3. 65535보다 크다 = port는 1에서 65535 사이의 숫자만 존재함 
            !Number.isInteger(port) ||
            port < 1 ||
            port > 65535
        ) {
            throw new Error('유효하지 않은 DB 포트 번호입니다.')
        }
        const user = this.configService.getOrThrow<string>('DB_USER');
        const password = this.configService.getOrThrow<string>('DB_PASSWORD');
        const database = this.configService.getOrThrow<string>('DB_NAME');

        this.pool = mysql.createPool({
            host,
            port,
            user,
            password,
            database,
            timezone: 'Z'
        });
    }

    query<T extends QueryResult>(sql: string, params?: unknown[]): Promise<[T, FieldPacket[]]>{
        // SQL 실행
        return this.pool.query<T>(sql, params);
    }

async transaction<T>(
    task: (connection: PoolConnection) => Promise<T>
): Promise<T> {
    const connection = await this.pool.getConnection();
    let destroyed = false;

    try {
        await connection.beginTransaction();

        const result = await task(connection);

        await connection.commit();

        return result;
    } catch (error) {
        try {
            await connection.rollback();
        } catch {
            connection.destroy();
            destroyed = true;
        }

        throw error;
    } finally {
        if (!destroyed) {
            connection.release();
        }
    }
}

    async onModuleDestroy(): Promise<void>{
        await this.pool.end();
    }
}