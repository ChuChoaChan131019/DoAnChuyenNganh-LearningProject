import { Module } from '@nestjs/common';

import { SupabaseModule } from '../../config/supabase.module.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';

import { CodeExercisesController } from './code-exercises.controller.js';
import { CodeExercisesService } from './code-exercises.service.js';
import { LearnerCodeExercisesController } from './learner-code-exercises.controller.js';
import { LearnerCodeExercisesService } from './learner-code-exercises.service.js';
import { CsharpRunnerService } from './csharp-runner.service.js';
import { JavascriptRunnerService } from './javascript-runner.service.js';
import { JavaRunnerService } from './java-runner.service.js';
import { PythonRunnerService } from './python-runner.service.js';
import { CodeRunnerService } from './code-runner.service.js';
import { CodeExercisePublishService } from './code-exercise-publish.service.js';
import { CodeExerciseGradingService } from './code-exercise-grading.service.js';
import { LearnerLessonCodeController } from './learner-lesson-code.controller.js';

@Module({
  imports: [SupabaseModule],
  controllers: [CodeExercisesController, LearnerCodeExercisesController, LearnerLessonCodeController],
  providers: [
    CodeExercisesService,
    LearnerCodeExercisesService,
    CsharpRunnerService,
    JavascriptRunnerService,
    JavaRunnerService,
    PythonRunnerService,
    CodeRunnerService,
    JwtAuthGuard,
    RolesGuard,
    CodeExercisePublishService,
    CodeExerciseGradingService,
  ],
})
export class CodeExercisesModule {}
