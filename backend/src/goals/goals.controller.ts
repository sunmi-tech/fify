import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Body,
  Patch,
  Delete,
  UseGuards,
} from '@nestjs/common';
import { GoalsService } from './goals.service.js';
import { CreateGoalDto } from './dto/create-goal.dto.js';
import { UpdatedGoalDto } from './dto/update-goal.dto.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentUserId } from '../auth/decorators/current-user-id.decorator.js';

// /goals로 들어오는 HTTP 요청을 이 Controller가 담당한다.
@UseGuards(AuthGuard)
@Controller('goals')
export class GoalsController {
  // constructor는 클래스로 객체가 만들어질때 실행되는 특별한 매서드
  // private는 property를 GoalsController 내부에서만 사용하겠다는 의미
  // readonly는 한번 설정된 property를 나중에 다른 값으로 다시 할당하지 못하게 함
  constructor(private readonly goalsService: GoalsService) {}

  @Get()
  // 사람이 코드를 읽기 쉽게 우리가 의미 있게 붙이는 것일 뿐인 이름
  // Goal 목록조회 API
  getGoals(@CurrentUserId() userId: number) {
    // getGoals는 함수 그자체
    // getGoals() 는 함수 실행
    return this.goalsService.getGoals(userId);
  }

  // 여기서 URL parameter이름을 id라고 정의해둠
  @Get(':id')
  // @Param('id')는 Nest JS에게 URL parameter중 'id'라는 이름의 값을 찾아서 바로 뒤의 함수 매개변수에 넣어줘. 라는 의미
  getGoal(@Param('id', ParseIntPipe) id: number, @CurrentUserId() userId: number) {
    return this.goalsService.getGoal(id, userId);
  }

  @Post()
  //@Body는 요청 본문에 담긴 JSON 데이터를 body 매개변수로 받아오는 역할을 함
  // new ValidationPipe는 ValidationPipe 클래스의 인스턴스를 생성하는 코드
  // @UsePipse는 NestJS에게 이 API를 처리할 때 지정한 Pipe를 사용하라고 알려주는 데코레이터 
  createGoal(@Body() body: CreateGoalDto, @CurrentUserId() userId: number) {
    return this.goalsService.createGoal(body.name, body.goalAmount, userId);
  }

  @Patch(':id')
  updateGoal(
    @Param('id', ParseIntPipe) id:number,
    @Body() body: UpdatedGoalDto,
    @CurrentUserId() userId: number
  ) {
    // TODO: GoalService의 updateGoal() 호출
    return this.goalsService.updateGoal(
      id,
      body.name,
      body.goalAmount,
      userId,
    )
  }

  @Delete(':id')
  deleteGoal(@Param('id', ParseIntPipe) id:number, @CurrentUserId() userId: number): Promise<void>  {
    return this.goalsService.deleteGoal(
      id,
      userId
    )
  }
}
