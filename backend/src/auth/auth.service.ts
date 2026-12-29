import { Injectable, BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { UsersService } from '../users/users.service.js';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { RefreshTokensService } from './refresh-tokens.service.js';
import { DatabaseService } from '../database/database.service.js';

type UserResponse = {
    id: number;
    email: string;
}

type RegisterResponse = UserResponse

type LoginResponse = {
    accessToken: string;
    refreshToken: string;
    user : UserResponse;
}

type RefreshResponse = {
    accessToken: string;
    refreshToken: string;
}

type RefreshTokenData = {
    refreshToken: string;
    tokenHash: string;
    familyId: string;
    expiresAt: Date;
}

type RefreshResult = true | RefreshResponse;

@Injectable()
export class AuthService {
    constructor(private readonly usersService: UsersService, private readonly jwtService: JwtService, private readonly refreshTokensService: RefreshTokensService, private readonly databaseService: DatabaseService){}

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
        // Refresh Token 발급
        const tokenData = this.createRefreshTokenData();

        await this.databaseService.transaction(async (connection) => {
            // Family 테이블에 로그인 세션 정보 저장
            await this.refreshTokensService.createTokenFamily(
                tokenData.familyId,
                user.id,
                tokenData.expiresAt,
                connection
            );
            // Token 테이블에 해시값 저장 
        await this.refreshTokensService.createRefreshToken(
            tokenData.familyId,
            tokenData.tokenHash,
            connection
        );
        });

        return {
            accessToken,
            refreshToken : tokenData.refreshToken,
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

    async refresh(refreshToken: string): Promise<RefreshResponse> {
        // 1. 전달받은 Refresh Token 해싱
        const tokenHash = this.hashRefreshToken(refreshToken);

        // 2. 기존 토큰 조회 및 Family ID 확인
        const storedToken =
            await this.refreshTokensService.findByTokenHash(tokenHash);

        if (!storedToken) {
            throw new UnauthorizedException(
                '유효하지 않은 Refresh Token입니다.'
            );
        }

        // 3. 트랜잭션 시작
        const transactionResult = await this.databaseService.transaction(
            async (connection): Promise<RefreshResult> => {

                // 4. Family 단위 잠금 획득
                const isFamilyLocked =
                    await this.refreshTokensService.lockTokenFamily(
                        storedToken.family_id,
                        connection
                    );

                if (!isFamilyLocked) {
                    throw new UnauthorizedException(
                        '유효하지 않은 Refresh Token입니다.'
                    );
                }

                // 5. 잠금 획득 후 최신 토큰 조회 및 Family ID 검증
                const latestToken =
                    await this.refreshTokensService.findByTokenHashForUpdate(
                        tokenHash,
                        connection
                    );

                if (
                    !latestToken ||
                    latestToken.family_id !== storedToken.family_id
                ) {
                    throw new UnauthorizedException(
                        '유효하지 않은 Refresh Token입니다.'
                    );
                }

                // 6. Family 폐기 여부 검증
                if (latestToken.family_revoked_at !== null) {
                    throw new UnauthorizedException(
                        '유효하지 않은 Refresh Token입니다.'
                    );
                }

                // 7. Refresh Token 만료 여부 검증
                const expiresAtMs = latestToken.expires_at.getTime();

                if (
                    !Number.isFinite(expiresAtMs) ||
                    expiresAtMs <= Date.now()
                ) {
                    throw new UnauthorizedException(
                        '유효하지 않은 Refresh Token입니다.'
                    );
                }

                // 8. 개별 토큰 폐기 여부 검증 및 Reuse Detection
                if (latestToken.token_revoked_at !== null) {
                    const isFamilyRevoked =
                        await this.refreshTokensService.revokeTokenFamily(
                            latestToken.family_id,
                            connection
                        );

                    if (!isFamilyRevoked) {
                        throw new Error(
                            'Refresh Token Family 폐기에 실패했습니다.'
                        );
                    }

                    return true;
                }

                // 9. 새로운 Refresh Token 데이터 생성
                const newTokenData = this.createRotatedRefreshTokenData(
                    latestToken.family_id,
                    latestToken.expires_at
                );

                // 10. 기존 Refresh Token 폐기
                const isRevoked =
                    await this.refreshTokensService.revokeRefreshToken(
                        latestToken.id,
                        connection
                    );

                if (!isRevoked) {
                    throw new UnauthorizedException(
                        '유효하지 않은 Refresh Token입니다.'
                    );
                }

                // 11. 새로운 Refresh Token 저장
                await this.refreshTokensService.createRefreshToken(
                    newTokenData.familyId,
                    newTokenData.tokenHash,
                    connection
                );

                // 12. 새로운 Access Token 발급
                const payload = {
                    sub: latestToken.user_id
                };

                const accessToken =
                    await this.jwtService.signAsync(payload);

                // 13. 신규 토큰 정보 반환
                return {
                    refreshToken: newTokenData.refreshToken,
                    accessToken
                };
            }
        );

        // 14. Reuse Detection 결과 처리
        // 트랜잭션이 Commit된 이후 실행
        if (transactionResult === true) {
            throw new UnauthorizedException(
                '유효하지 않은 Refresh Token입니다.'
            );
        }

        // 15. 정상적인 재발급 결과 반환
        return transactionResult;
    }

    async logout(refreshToken: string): Promise<void> {
        // 1. refreshToken 해싱
        const tokenHash = this.hashRefreshToken(refreshToken);
        // 2. DB에서 기존 토큰 조회
        const storedToken = await this.refreshTokensService.findByTokenHash(tokenHash);

        // DB에 토큰이 없으면 로그아웃 종로
        if (!storedToken){
            return;
        }

        // 3. 트랜젝션 시작
        await this.databaseService.transaction(async (connection) => {
            // 4. Family 잠금 획득
            const isFamilyLocked = await this.refreshTokensService.lockTokenFamily(storedToken.family_id, connection);

            if (!isFamilyLocked){
                return ;
            }

            // 5. Family 전체 폐기
            await this.refreshTokensService.revokeTokenFamily(storedToken.family_id, connection);
        })
    }

}
