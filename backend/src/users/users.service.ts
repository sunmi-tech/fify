import { Injectable, ConflictException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { isDuplicateEntryError } from '../database/database-error.util.js';

interface UserRow extends RowDataPacket {
  id: number;
  email: string;
  password_hash: string;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class UsersService {
  constructor(private readonly databaseService: DatabaseService) {}

  async findByEmail(email: string): Promise<UserRow | null> {
    const [rows] = await this.databaseService.query<UserRow[]>(
      `SELECT * FROM users WHERE email = ?`,
      [email],
    );

    const user = rows[0];
    return user ?? null;
  }

  async createUser(email: string, passwordHash: string): Promise<number> {
    try {
      const [result] = await this.databaseService.query<ResultSetHeader>(
        'INSERT INTO users (email, password_hash) VALUES (?,?)',
        [email, passwordHash],
      );
      // 생성된 사용자 ID 반환
      return result.insertId;
    } catch (error) {
      if (isDuplicateEntryError(error)) {
        throw new ConflictException('이미 가입된 이메일입니다.');
      }
      throw error;
    }
  }
}
