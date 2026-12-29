import { IsString, Matches } from "class-validator";

export class RefreshTokenDto {
    @IsString()
    // Matches는 정규표현식의 규칙과 일치하는지 검토하는 데코레이터 
    @Matches(/^[0-9a-f]{64}$/, {
        message: '유효하지 않은 Refresh Token 형식입니다.'
    })
    refreshToken: string;
}