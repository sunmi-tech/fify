import { BadRequestException } from "@nestjs/common"
import { IsEmail, IsString, MaxLength, MinLength } from "class-validator"


export class RegisterDto {
    // email 속성
    @IsEmail()
    @MaxLength(255)
    email!: string
    // password 속성 
    @IsString()
    @MinLength(15)
    password!: string
}