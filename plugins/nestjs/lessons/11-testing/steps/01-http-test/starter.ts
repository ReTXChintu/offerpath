// ==== file: signup.module.ts ====
import { Body, ConflictException, Controller, Injectable, Module, Post } from '@nestjs/common';

@Injectable()
export class Mailer {
  async send(to: string, subject: string) {
    throw new Error('A test must not send real mail');
  }
}

@Injectable()
export class SignupService {
  private readonly emails: string[] = [];

  constructor(private readonly mailer: Mailer) {}

  async signup(email: string) {
    if (this.emails.includes(email)) throw new ConflictException('Already signed up');
    this.emails.push(email);
    await this.mailer.send(email, 'Welcome');
    return { id: this.emails.length, email };
  }
}

@Controller('signup')
export class SignupController {
  constructor(private readonly signups: SignupService) {}

  @Post()
  signup(@Body('email') email: string) {
    return this.signups.signup(email);
  }
}

@Module({ controllers: [SignupController], providers: [SignupService, Mailer] })
export class SignupModule {}

// ==== file: signup.spec.ts ====
import assert from 'node:assert/strict';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { Mailer, SignupModule } from './signup.module';

export async function signupTest() {
  const sent: string[] = [];
  const moduleRef = await Test.createTestingModule({ imports: [SignupModule] })
    // TODO: a fake Mailer
    .compile();
  const app = moduleRef.createNestApplication();
  await app.init();

  try {
    const first = await request(app.getHttpServer())
      .post('/signup')
      .send({ email: 'asha@example.com' });
    assert.equal(first.status, 201);
    // TODO: the body, the mail, and the second signup
  } finally {
    await app.close();
  }
}
