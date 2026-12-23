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
    token_revoked_at: Date | null;
    family_revoked_at: Date | null;
}
interface TokenFamilyLockRow extends RowDataPacket {
  id: string;
}

@Injectable()
export class RefreshTokensService {
  constructor(private readonly databaseService: DatabaseService) {}


  async createTokenFamily(familyId: string, userId: number, expiresAt: Date, connection: PoolConnection): Promise<void>{
    await connection.query<ResultSetHeader>(
      `INSERT INTO refresh_token_families
        (id, user_id, expires_at)
       VALUES (?, ?, ?)`,
       [familyId, userId, expiresAt]
    );
  }

  async createRefreshToken(
    familyId: string,
    tokenHash: string,
    connection?: PoolConnection
): Promise<number> {
    const executor = connection ?? this.databaseService;

    const [result] = await executor.query<ResultSetHeader>(
        'INSERT INTO refresh_tokens (family_id, token_hash) VALUES (?, ?)',
        [familyId, tokenHash]
    );

    return result.insertId;
}

  async findByTokenHash(tokenHash: string, connection?: PoolConnection): Promise<RefreshTokenRow | null>{
    const executor = connection ?? this.databaseService;

    const [rows] = await executor.query<RefreshTokenRow[]>(
        `
          SELECT
            rt.id,
            rt.family_id,
            rt.token_hash,
            rt.created_at,
            rt.revoked_at AS token_revoked_at,
            rtf.user_id,
            rtf.expires_at,
            rtf.revoked_at AS family_revoked_at
          FROM refresh_tokens AS rt
          INNER JOIN refresh_token_families AS rtf
            ON rt.family_id = rtf.id
          WHERE rt.token_hash = ?
        `,
        [tokenHash]
    );

    // 반환 로직
    return rows[0] ?? null
  }

  async findByTokenHashForUpdate(tokenHash: string, connection: PoolConnection): Promise<RefreshTokenRow | null> {
    const [rows] = await connection.query<RefreshTokenRow[]>(`
      SELECT 
        rt.id,
        rt.family_id,
        rt.token_hash,
        rt.created_at,
        rt.revoked_at AS token_revoked_at,
        rtf.user_id,
        rtf.expires_at,
        rtf.revoked_at AS family_revoked_at
      FROM refresh_tokens AS rt
      INNER JOIN refresh_token_families AS rtf
        ON rt.family_id = rtf.id
      WHERE rt.token_hash = ?
      FOR UPDATE
      `, [tokenHash]);

      return rows[0] ?? null;
  }

  async revokeRefreshToken(id: number, connection?: PoolConnection): Promise<boolean>{
    const executor = connection ?? this.databaseService;

    const [result] = await executor.query<ResultSetHeader>(
        'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND revoked_at IS NULL;',
        [id]
    );

    return result.affectedRows === 1;
  }

  async lockTokenFamily(familyId: string, connection: PoolConnection ): Promise<boolean>{
    const [rows] = await connection.query<TokenFamilyLockRow[]>(
      `SELECT id
       FROM refresh_token_families
       WHERE id = ?
       FOR UPDATE
      `,
      [familyId]
    );

    return rows.length === 1;
  }

  async revokeTokenFamily(
    familyId: string,
    connection: PoolConnection
): Promise<boolean> {
    const [result] = await connection.query<ResultSetHeader>(
        `UPDATE refresh_token_families
         SET revoked_at = CURRENT_TIMESTAMP
         WHERE id = ?
           AND revoked_at IS NULL`,
        [familyId]
    );

    return result.affectedRows === 1;
}
}