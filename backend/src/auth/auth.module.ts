import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { RefreshTokensService } from './refresh-tokens.service.js';
import { DatabaseModule } from '../database/database.module.js';

@Module({
    imports: [UsersModule, JwtModule.registerAsync({
        inject: [ConfigService],
        useFactory: (configService: ConfigService) => {
            // JWT 설정 객체 반환
            return { 
                secret: configService.getOrThrow<string>('JWT_SECRET'),
                signOptions: {
                    expiresIn: '15m',
                    algorithm: 'HS256'
                }
            } 
        }
    }), DatabaseModule],
    providers: [AuthService, RefreshTokensService],
    controllers: [AuthController],
    exports: [JwtModule]
})
export class AuthModule {}
