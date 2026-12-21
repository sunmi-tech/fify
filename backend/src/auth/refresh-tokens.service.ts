import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';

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
  ): Promise<number> {
    const [result] = await this.databaseService.query<ResultSetHeader>(
      'INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at) VALUES (?, ?, ?, ?)',
      [userId, familyId, tokenHash, expiresAt]
    );

    return result.insertId;
  }

  async findByTokenHash(tokenHash: string): Promise<RefreshTokenRow | null>{
    const [rows] = await this.databaseService.query<RefreshTokenRow[]>(
        'SELECT * FROM refresh_tokens WHERE token_hash = ?',
        [tokenHash]
    );

    // 반환 로직
    return rows[0] ?? null
  }

  async revokeRefreshToken(id: number): Promise<boolean>{
    const [result] = await this.databaseService.query<ResultSetHeader>(
        'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND revoked_at IS NULL;',
        [id]
    );

    return result.affectedRows === 1;
  }

  async revokeTokenFamily(familyId: string): Promise<number>{
    const [result] = await this.databaseService.query<ResultSetHeader>('UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE family_id = ? AND revoked_at IS NULL;',
        [familyId]
    );

    return result.affectedRows;
  }
}