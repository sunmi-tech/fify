import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { ResultSetHeader, RowDataPacket, PoolConnection } from 'mysql2/promise';

interface RefreshTokenRow extends RowDataPacket {
    id: number;
    user_id: number;
    family_id: string;
    token_hash: string;
    expires_at: Date;
    created_at: Date;
    revoked_at: Date | null;
}

@Injectable()
export class RefreshTokensService {
  constructor(private readonly databaseService: DatabaseService) {}

async createRefreshToken(
    userId: number,
    familyId: string,
    tokenHash: string,
    expiresAt: Date,
    connection?: PoolConnection
): Promise<number> {
    const executor = connection ?? this.databaseService;

    const [result] = await executor.query<ResultSetHeader>(
        'INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at) VALUES (?, ?, ?, ?)',
        [userId, familyId, tokenHash, expiresAt]
    );

    return result.insertId;
}

  async findByTokenHash(tokenHash: string, connection?: PoolConnection): Promise<RefreshTokenRow | null>{
    const executor = connection ?? this.databaseService;

    const [rows] = await executor.query<RefreshTokenRow[]>(
        'SELECT * FROM refresh_tokens WHERE token_hash = ?',
        [tokenHash]
    );

    // 반환 로직
    return rows[0] ?? null
  }

  async revokeRefreshToken(id: number, connection?: PoolConnection): Promise<boolean>{
    const executor = connection ?? this.databaseService;

    const [result] = await executor.query<ResultSetHeader>(
        'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND revoked_at IS NULL;',
        [id]
    );

    return result.affectedRows === 1;
  }

  async revokeTokenFamily(familyId: string, connection?: PoolConnection): Promise<number>{
    const executor = connection ?? this.databaseService;

    const [result] = await executor.query<ResultSetHeader>('UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE family_id = ? AND revoked_at IS NULL;',
        [familyId]
    );

    return result.affectedRows;
  }
}