import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService, JsonWebTokenError } from '@nestjs/jwt';
import type { Request } from 'express';

interface JwtPayload {
  sub: number;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  user?: {
    id: number
  }
}

// CanActivate : Guard가 준수해야하는 인터페이스, ExecutionContext: 현재 요청의 실행 환경에 접근
// Injectable : NestJS의 의존성 주입을 위한 데코레이터
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService){}

  async canActivate(
    context: ExecutionContext,
  ): Promise<boolean> {
    
    // HTTP Request 객체 가져오기 
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization
    if (!authorization){
      throw new UnauthorizedException('인증 토큰이 필요합니다.')
    }
    const parts = authorization.split(' ');
    if (parts.length !== 2){
      throw new UnauthorizedException('잘못된 인증 토큰 형식입니다.')
    }

    const [scheme, token] = parts;

    if (scheme.toLowerCase() !== 'bearer' || !token ){
      throw new UnauthorizedException('잘못된 인증 토큰 형식입니다.')
    }

    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        algorithms: ['HS256']
      });

      // 사용자 ID 검증 조건문 작성
      if(!Number.isSafeInteger(payload.sub) || payload.sub <= 0){
        throw new UnauthorizedException('유효하지 않은 사용자 정보입니다.')
      }
      if (!Number.isSafeInteger(payload.iat) || !Number.isSafeInteger(payload.exp) || payload.iat <= 0 || payload.exp <= 0 || payload.exp <= payload.iat){
        throw new UnauthorizedException('유효하지 않은 토큰 시간 정보입니다.')
      }

      request.user = {
        id: payload.sub
      }

    } catch (error){
      if (error instanceof JsonWebTokenError){
        throw new UnauthorizedException('유효하지 않거나 만료된 인증 토큰입니다.');
      }
      throw error;
    }
    
    return true;
  }

  
}
