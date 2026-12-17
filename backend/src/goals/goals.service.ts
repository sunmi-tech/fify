import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { DatabaseService } from '../database/database.service.js';
import { isDuplicateEntryError } from '../database/database-error.util.js';

type Goal = {
  id: number;
  name: string;
  goalAmount: number;
};
// MySQL에서 조회한 데이터 구조
interface GoalRow extends RowDataPacket {
  id: number;
  name: string;
  goal_amount: number;
}

// NestJS가 이 클래스를 관리하고, 필요한 곳에 제공할 수 있게한다. DI
@Injectable()
export class GoalsService {
  // 생성자 주입 코드 작성 
  constructor(
    private readonly databaseService: DatabaseService
  ){}

  private handleDatabaseError(error: unknown): never {
    //1. 네 가지 조건을 활용한 타입 가드
    if (
      isDuplicateEntryError(error)
    ) {
      throw new ConflictException('중복된 목표 이름입니다.');
    }
    throw error;
    //2. 중복 오류라면 ConfilctException 발생
    //3. 중복 오류가 아니라면 기존 오류 전파
  }

  async getGoals(userId: number): Promise<Goal[]> {
    const [rows] = await this.databaseService.query<GoalRow[]>('SELECT * FROM goals WHERE user_id = ?', [userId]);

    const goals = rows.map((row) => {
      return {
        id: row.id,
        name: row.name,
        goalAmount: row.goal_amount,

      };
    });

    return goals;
  }

  async getGoal(id: number, userId: number): Promise<Goal> {
    const [rows] = await this.databaseService.query<GoalRow[]>(
      'SELECT * FROM goals WHERE id = ? AND user_id = ?',
      // ? 안에 들어갈 파라미터 바인딩은 pool.query의 두번째 인자에 들어간다.
      [id, userId],
    );

    const row = rows[0];

    if (row === undefined) {
      throw new NotFoundException('Goal을 찾을 수 없습니다.');
    }

    return {
      id: row.id,
      name: row.name,
      goalAmount: row.goal_amount,
    };
  }

  async createGoal(name: string, goalAmount: number, userId: number): Promise<Goal> {
    // some()은 JavaScript 배열 매소드로, 배열의 요소 중,
    // 주어진 조건을 만족하는 요소가 하나라도 존재하는지 검사하는 매소드로
    // boolean을 반

    try {
      const [result] = await this.databaseService.query<ResultSetHeader>(
        'INSERT INTO goals (name, goal_amount, user_id) VALUES (?,?,?)',
        [name, goalAmount, userId],
      );

      // 1. 새 Goal 객체 생성
      const newGoal: Goal = {
        id: result.insertId,
        name,
        goalAmount,
      };
      return newGoal;
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  async updateGoal(
    id: number,
    name: string | undefined,
    goalAmount: number | undefined,
    userId: number,
  ): Promise<Goal> {
    // TODO: this.getGoal(id)를 호출해서
    // 기존 목표를 goal 변수에 저장하기
    const goal = await this.getGoal(id, userId);
    // ??는 왼쪽값이 null 또는 undefined일때만 오른쪽 값을 사용
    goal.name = name ?? goal.name;
    goal.goalAmount = goalAmount ?? goal.goalAmount;

    try {
      const [result] = await this.databaseService.query<ResultSetHeader>(
        'UPDATE goals SET name = ?, goal_amount = ? WHERE id = ? AND user_id = ?',
        [goal.name, goal.goalAmount, id, userId],
      );
      // affectedRows는 영향받은 행의 개수
      // 여러 요청이 동시에 처리되면서 조회되고 삭제가 된 후에 수정을 하게 되었을 경우
      // affectedRows가 0을 반환하게 될것이므로 해당 예외처리 작성
      if (result.affectedRows === 0) {
        throw new NotFoundException('수정할 목표를 찾을 수 없습니다.');
      }
      return goal;
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  async deleteGoal(id: number, userId: number): Promise<void> {
    const [result] = await this.databaseService.query<ResultSetHeader>('DELETE FROM goals WHERE id = ? AND user_id = ?',
      [id, userId]
    );
    if (result.affectedRows === 0) {
      throw new NotFoundException('삭제할 목표를 찾을 수 없습니다.');
    }
  }
}
