import { createParamDecorator, ExecutionContext, UnauthorizedException } from "@nestjs/common";
import type { AuthenticatedRequest } from "../auth.guard.js";

export const CurrentUserId = createParamDecorator((
    _data: unknown,
    context: ExecutionContext
): number => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    // 사용자 정보 존재 여부 검사
    if(!request.user){
        throw new UnauthorizedException('인증된 사용자 정보가 없습니다.')
    }
    
    return request.user.id
    // 사용자 ID 반환
})