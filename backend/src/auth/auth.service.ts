import { Injectable, BadRequestException, ConflictException } from '@nestjs/common';
import { UsersService } from '../users/users.service.js';
import bcrypt from 'bcrypt';

type RegisterResponse = {
    id: number;
    email: string;
}

@Injectable()
export class AuthService {
    constructor(private readonly usersService: UsersService){}

    async register(email: string, password: string): Promise<RegisterResponse>{
        // 비밀번호 바이트 검증 
        if(Buffer.byteLength(password, 'utf8') > 72){
            throw new BadRequestException('비밀번호는 72바이트를 초과할 수 없습니다.')
        }

        const existingUser = await this.usersService.findByEmail(email)
        if (existingUser){
            throw new ConflictException('이미 가입된 이메일입니다.')
        }

        // bcrypt.hash는 Promise<stinrg>을 반환하기 때문에 비동기 코드로 작성되어야함 
        const passwordHash = await bcrypt.hash(password, 12);
        // 사용자 정보 DB 저장
        const userId = await this.usersService.createUser(email, passwordHash);

        return { 
            id: userId,
            email
         };
    }
}
