import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { UsersService } from './users.service.js';

@Module({
    // 다른 모듈이 공개한 Provider 사용
    imports: [DatabaseModule],
    providers: [UsersService],
    // providers 현재 모듈에서 관리할 Provider 등록
    exports: [UsersService]
    // exports 다른 모듈에서도 사용할 수 있도록 Provider 공개
})
export class UsersModule {}
