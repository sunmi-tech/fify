import { Injectable, BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { UsersService } from '../users/users.service.js';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';

type UserResponse = {
    id: number;
    email: string;
}

type RegisterResponse = UserResponse

type LoginResponse = {
    accessToken: string;
    user : UserResponse;
}

@Injectable()
export class AuthService {
    constructor(private readonly usersService: UsersService, private readonly jwtService: JwtService){}

    async register(email: string, password: string): Promise<RegisterResponse>{
        // 비밀번호 바이트 검증 
        this.validatePasswordBytes(password)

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

    async login(email: string, password: string): Promise<LoginResponse>{
        // 비밀번호 바이트 검증
        this.validatePasswordBytes(password);
        // 사용자 조회
        const user = await this.usersService.findByEmail(email);
        // 사용자가 존재하지 않을 경우 예외 처리
        if (!user) {
            throw new UnauthorizedException('이메일 또는 비밀번호가 올바르지 않습니다.')
        }

        const isPasswordValid = await bcrypt.compare(password, user.password_hash);
        if(!isPasswordValid){
            throw new UnauthorizedException('이메일 또는 비밀번호가 올바르지 않습니다.')
        }

        const payload = {
            sub: user.id
        }

        // Access Token 발급
        const accessToken = await this.jwtService.signAsync(payload);

        return {
            accessToken,
            user: {
                id:user.id,
                email: user.email
            }
        }
    }

    private validatePasswordBytes(password: string): void {
        // 비밀번호 바이트 검증
        if(Buffer.byteLength(password, 'utf8') > 72){
            throw new BadRequestException('비밀번호는 72바이트를 초과할 수 없습니다.')
        }
    }



}
