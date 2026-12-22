import { Injectable, BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { UsersService } from '../users/users.service.js';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { RefreshTokensService } from './refresh-tokens.service.js';

type UserResponse = {
    id: number;
    email: string;
}

type RegisterResponse = UserResponse

type LoginResponse = {
    accessToken: string;
    user : UserResponse;
}

type RefreshTokenData = {
    refreshToken: string;
    tokenHash: string;
    familyId: string;
    expiresAt: Date;
}

@Injectable()
export class AuthService {
    constructor(private readonly usersService: UsersService, private readonly jwtService: JwtService, private readonly refreshTokensService: RefreshTokensService){}

    private readonly REFRESH_TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000;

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

    private generateRefreshToken(): string {
        // 직접작성
        const refreshToken = randomBytes(32).toString('hex');
        return refreshToken;
    }

    private hashRefreshToken(token: string): string {
        const tokenHash = createHash('sha256').update(token).digest('hex');

        return tokenHash;
    }

    private generateFamilyId(): string {
        return randomUUID();
    }

    private generateRefreshTokenExpiresAt(): Date {
        const expiresAt = Date.now() + this.REFRESH_TOKEN_TTL_MS;
        return new Date(expiresAt);
    }

    private createRefreshTokenData(): RefreshTokenData{
        const refreshToken = this.generateRefreshToken();
        const tokenHash = this.hashRefreshToken(refreshToken);
        const familyId = this.generateFamilyId();
        const expiresAt = this.generateRefreshTokenExpiresAt();

        return {
            refreshToken,
            tokenHash,
            familyId,
            expiresAt
        }
    }

    private createRotatedRefreshTokenData(familyId: string, expiresAt: Date): RefreshTokenData{
        const refreshToken = this.generateRefreshToken();
        const tokenHash = this.hashRefreshToken(refreshToken);

        return {
            refreshToken,
            tokenHash,
            familyId,
            expiresAt
        };
    }

    async refresh(refreshToken: string){
        const tokenHash = this.hashRefreshToken(refreshToken);
        const storedToken = await this.refreshTokensService.findByTokenHash(tokenHash);

        if (!storedToken){
            throw new UnauthorizedException('유효하지 않은 Refresh Token 입니다.')
        }

        // 만료 여부 검증 
        if (storedToken.expires_at.getTime() <= Date.now()){
            throw new UnauthorizedException('유효하지 않은 Refresh Token 입니다.')
        }

        // 폐기 여부 검증 
        if(storedToken.revoked_at !== null){
            await this.refreshTokensService.revokeTokenFamily(storedToken.family_id);
            throw new UnauthorizedException('유효하지 않은 Refresh Token 입니다.')
        }
    }
}
