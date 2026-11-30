import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { pool } from '../database/database.js';
import type { RowDataPacket, ResultSetHeader  } from 'mysql2';


type Goal = {
  id: number;
  name: string;
  goalAmount: number;
}
// MySQL에서 조회한 데이터 구조 
interface GoalRow extends RowDataPacket {
  id: number;
  name: string;
  goal_amount: number
}

// NestJS가 이 클래스를 관리하고, 필요한 곳에 제공할 수 있게한다.
@Injectable()
export class GoalsService {
  private nextId = 3;

  private readonly goals: Goal[] = [
    {
      id: 1,
      name: '10억만들기',
      goalAmount: 1_000_000_000,
    },
    {
        id: 2,
        name: '여행자금',
        goalAmount: 20_000_000,
    },
  ];

  async getGoals(): Promise<Goal[]> {
    const [rows] = await pool.query<GoalRow[]>('SELECT * FROM goals');
    
    const goals = rows.map((row) => {
      return {
        id : row.id,
        name: row.name,
        goalAmount: row.goal_amount
      };
    });

    return goals;
  }

  async getGoal(id: number): Promise<Goal>{
    const [rows] = await pool.query<GoalRow[]>(
      'SELECT * FROM goals WHERE id = ?',
      // ? 안에 들어갈 파라미터 바인딩은 pool.query의 두번째 인자에 들어간다.
      [id]
    );

    const row = rows[0];

    if (row === undefined) {
      throw new NotFoundException('Goal을 찾을 수 없습니다.')
    };

    return {
      id: row.id,
      name: row.name,
      goalAmount: row.goal_amount
    }
  }

  createGoal(name: string, goalAmount: number): Goal {

    const exists = this.goals.some(
      (goal) => goal.name === name,
    );

    if(exists){
      throw new ConflictException('중복된 목표 이름입니다.')
    }

    const ids = this.goals.map((goal) => goal.id);
    const newId = this.nextId++;

    // 1. 새 Goal 객체 생성
    const newGoal: Goal = {
      id: newId,
      name: name,
      goalAmount: goalAmount 
    }
    // 2. this.goals 배열에 추가
    // 서버의 목표 목록에 저장
    this.goals.push(newGoal)
    // 3. 생성한 Goal 반환
    // 함수를 호출한 쪽에 생성 결과 전달 
    return newGoal;
  }

  async updateGoal(id: number, name?: string, goalAmount?: number): Promise<Goal> {
    // TODO: this.getGoal(id)를 호출해서
    // 기존 목표를 goal 변수에 저장하기 
    const goal = await this.getGoal(id);
    // ??는 왼쪽값이 null 또는 undefined일때만 오른쪽 값을 사용
    goal.name = name ?? goal.name;
    goal.goalAmount = goalAmount ?? goal.goalAmount;

    const [result] = await pool.query<ResultSetHeader>(
      'UPDATE goals SET name = ?, goal_amount = ? WHERE id = ?',
      [goal.name, goal.goalAmount, id]
    );
    // affectedRows는 영향받은 행의 개수 
    // 여러 요청이 동시에 처리되면서 조회되고 삭제가 된 후에 수정을 하게 되었을 경우
    // affectedRows가 0을 반환하게 될것이므로 해당 예외처리 작성 
    if (result.affectedRows === 0){
      throw new NotFoundException('수정할 목표를 찾을 수 없습니다.')
    }

    return goal;
  }

  deleteGoal(id: number): void {
    const index = this.goals.findIndex(
      (goal) => goal.id === id
    );

    if (index === -1) {
      throw new NotFoundException('삭제할 목표를 찾을 수 없습니다.')
    }

    this.goals.splice(index, 1);
  }
}
