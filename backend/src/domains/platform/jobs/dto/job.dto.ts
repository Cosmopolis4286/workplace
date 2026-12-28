import { PartialType } from '@nestjs/mapped-types';
import {
  JobApplicationStatus,
  JobModality,
  JobStatus,
  JobType,
} from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEmail,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

// Estos cuerpos se validan con el ValidationPipe global (whitelist +
// forbidNonWhitelisted): solo pasan los campos declarados aquí. Antes eran
// `interface`, que no se validan, y un empleador podía enviar `employerId`,
// `commerceId`, `id` o `status` y escribirlos tal cual en la base.
const MAX_SALARY = 1_000_000_000;

export class CreateJobAlertDto {
  /** Lo que busca: «cajero», «chef en Caracas». */
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  query!: string;
}

export class CreateJobDto {
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  title: string;

  @IsString()
  @MinLength(10)
  @MaxLength(5000)
  description: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  requirements?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  benefits?: string[];

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_SALARY)
  salaryMin?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_SALARY)
  salaryMax?: number;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  salaryCurrency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  location?: string;

  @IsOptional()
  @IsEnum(JobType)
  type?: JobType;

  @IsOptional()
  @IsEnum(JobModality)
  modality?: JobModality;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  experienceLevel?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15)
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  tags?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(100)
  categoryId?: string;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}

export class UpdateJobDto extends PartialType(CreateJobDto) {
  @IsOptional()
  @IsEnum(JobStatus)
  status?: JobStatus;
}

export class CreateApplicationDto {
  @IsUUID()
  jobId: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  coverLetter?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(150)
  email?: string;
}

export class UpdateApplicationStatusDto {
  @IsEnum(JobApplicationStatus, { message: 'Estado de postulación inválido' })
  status: JobApplicationStatus;
}

export class CreateJobCategoryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  color?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  icon?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  // Rubros (UserCategory.id) a los que aplica — ver CategoryScopeService.
  // Vacío/omitido = visible para cualquier rubro.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  userCategoryIds?: string[];
}

export class UpdateJobCategoryDto extends PartialType(CreateJobCategoryDto) {}
