import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';

@Controller('auth')
export class AuthController {
    constructor(private readonly authService: AuthService){}

    @Post('register')
    register(@Body() body: RegisterDto){
        return this.authService.register(
            body.email,
            body.password
        );
    }

    @Post('login')
    @HttpCode(HttpStatus.OK)
    login(@Body() body: LoginDto){
        return this.authService.login(
            body.email,
            body.password
        )
    }

    @Post('refresh')
    @HttpCode(HttpStatus.OK)
    // UsePipes는 NestJS에서 요청 데이터의 유효성을 검사하거나, 변환하는 Pipe를 특정 Controller 또는 매서드에 적용하는 데코레이터임.
    // whitelist: true는 DTO에 정의되지 않은 요청 속성을 제거하는 옵션 
    refresh(@Body() body: RefreshTokenDto) {
        return this.authService.refresh(body.refreshToken);
    }

    @Post('logout')
    // Http응답 상태 코드를 직접 지정하는 데코레이터로, No Content는 204 반환
    @HttpCode(HttpStatus.NO_CONTENT)
    async logout(@Body() body:RefreshTokenDto): Promise<void> {
        await this.authService.logout(body.refreshToken);
    }
}
