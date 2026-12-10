import { Module } from '@nestjs/common';
import { GoalsController } from './goals.controller.js';
import { GoalsService } from './goals.service.js';
import { DatabaseModule } from '../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  controllers: [GoalsController],
  providers: [GoalsService],
  imports: [DatabaseModule, AuthModule]
})
export class GoalsModule {}
