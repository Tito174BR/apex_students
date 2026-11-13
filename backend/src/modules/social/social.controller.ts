import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Param,
  Patch,
  Put,
  Post,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import { SocialRepository } from './social.repository.js';

interface ProfileBody {
  username?: unknown;
  bio?: unknown;
  visibility?: unknown;
}

interface PostBody {
  body?: unknown;
  groupSlug?: unknown;
}

interface ReportBody {
  reason?: unknown;
}

interface GroupBody {
  slug?: unknown;
  name?: unknown;
  description?: unknown;
  visibility?: unknown;
}

interface ReviewBody {
  status?: unknown;
  postStatus?: unknown;
}

@Controller('social')
export class SocialController {
  constructor(
    @Inject(SocialRepository) private readonly social: SocialRepository,
    @Inject(AuthContextRepository) private readonly auth: AuthContextRepository,
  ) {}

  @Get('feed')
  async feed() {
    if (!this.social.available) throw this.databaseUnavailable();
    return this.social.listFeed();
  }

  @Get('groups')
  async groups() {
    if (!this.social.available) throw this.databaseUnavailable();
    return this.social.listGroups();
  }

  @Post('groups')
  async createGroup(@Body() body: GroupBody, @Req() request: Request) {
    const slug = this.text(body.slug, 'slug').toLowerCase();
    const name = this.text(body.name, 'name');
    const description =
      typeof body.description === 'string' ? body.description.trim() : '';
    const visibility = body.visibility;
    if (!/^[a-z0-9_]{3,40}$/.test(slug))
      throw new BadRequestException(
        'slug must use 3-40 lowercase letters, numbers or _',
      );
    if (name.length > 80) throw new BadRequestException('name is too long');
    if (description.length > 280)
      throw new BadRequestException('description is too long');
    if (visibility !== 'PUBLIC' && visibility !== 'PRIVATE')
      throw new BadRequestException('visibility must be PUBLIC or PRIVATE');
    try {
      return await this.social.createGroup(await this.userId(request), {
        slug,
        name,
        description,
        visibility,
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException('group slug is already taken');
      throw error;
    }
  }

  @Post('groups/:slug/join')
  async joinGroup(@Param('slug') slug: string, @Req() request: Request) {
    if (!/^[a-z0-9_]{3,40}$/.test(slug))
      throw new BadRequestException('group slug is invalid');
    const joined = await this.social.joinGroup(
      await this.userId(request),
      slug,
    );
    if (!joined) throw new BadRequestException('public group not found');
    return { joined: true };
  }

  @Get('groups/:slug/posts')
  async groupPosts(@Param('slug') slug: string) {
    if (!this.social.available) throw this.databaseUnavailable();
    if (!/^[a-z0-9_]{3,40}$/.test(slug))
      throw new BadRequestException('group slug is invalid');
    return this.social.listGroupFeed(slug);
  }

  @Post('posts')
  async createPost(@Body() body: PostBody, @Req() request: Request) {
    const text = this.text(body.body, 'body');
    if (text.length > 1000) throw new BadRequestException('body is too long');
    const userId = await this.userId(request);
    if (!(await this.social.findMine(userId)))
      throw new BadRequestException('social profile is required');
    const groupSlug =
      typeof body.groupSlug === 'string'
        ? body.groupSlug.trim().toLowerCase()
        : undefined;
    if (groupSlug && !/^[a-z0-9_]{3,40}$/.test(groupSlug))
      throw new BadRequestException('group slug is invalid');
    try {
      return await this.social.createPost(userId, text, groupSlug);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === 'group membership is required'
      )
        throw new BadRequestException(error.message);
      throw error;
    }
  }

  @Delete('posts/:id')
  async deletePost(@Param('id') postId: string, @Req() request: Request) {
    if (!isUuid(postId)) throw new BadRequestException('post id is invalid');
    const deleted = await this.social.deletePost(
      await this.userId(request),
      postId,
    );
    if (!deleted) throw new BadRequestException('post not found');
    return { deleted: true };
  }

  @Post('posts/:id/reports')
  async reportPost(
    @Param('id') postId: string,
    @Body() body: ReportBody,
    @Req() request: Request,
  ) {
    if (!isUuid(postId)) throw new BadRequestException('post id is invalid');
    const reason = this.text(body.reason, 'reason');
    if (reason.length > 280)
      throw new BadRequestException('reason is too long');
    await this.social.reportPost(await this.userId(request), postId, reason);
    return { reported: true };
  }

  @Get('moderation/reports')
  async reports(@Req() request: Request) {
    await this.moderator(request);
    return this.social.listReports();
  }

  @Patch('moderation/reports/:id')
  async reviewReport(
    @Param('id') reportId: string,
    @Body() body: ReviewBody,
    @Req() request: Request,
  ) {
    await this.moderator(request);
    if (!isUuid(reportId))
      throw new BadRequestException('report id is invalid');
    if (body.status !== 'REVIEWED' && body.status !== 'DISMISSED')
      throw new BadRequestException('status is invalid');
    if (
      body.postStatus !== undefined &&
      body.postStatus !== 'PUBLISHED' &&
      body.postStatus !== 'HIDDEN'
    ) {
      throw new BadRequestException('postStatus is invalid');
    }
    const reviewed = await this.social.reviewReport(
      reportId,
      body.status,
      body.postStatus as 'PUBLISHED' | 'HIDDEN' | undefined,
    );
    if (!reviewed) throw new BadRequestException('report not found');
    return { reviewed: true };
  }

  @Get('profiles/:username')
  async profile(@Param('username') username: string) {
    if (!this.social.available) throw this.databaseUnavailable();
    const profile = await this.social.findByUsername(username.trim());
    if (!profile) throw new BadRequestException('profile not found');
    return profile;
  }

  @Get('profiles/:username/posts')
  async profilePosts(@Param('username') username: string) {
    if (!this.social.available) throw this.databaseUnavailable();
    return this.social.listProfileFeed(username.trim());
  }

  @Get('me')
  async mine(@Req() request: Request) {
    const userId = await this.userId(request);
    return this.social.findMine(userId);
  }

  @Put('me')
  async save(@Body() body: ProfileBody, @Req() request: Request) {
    const username = this.text(body.username, 'username').toLowerCase();
    const bio = typeof body.bio === 'string' ? body.bio.trim() : '';
    const visibility = body.visibility;
    if (!/^[a-z0-9_]{3,30}$/.test(username))
      throw new BadRequestException(
        'username must use 3-30 lowercase letters, numbers or _',
      );
    if (bio.length > 280) throw new BadRequestException('bio is too long');
    if (visibility !== 'PUBLIC' && visibility !== 'PRIVATE')
      throw new BadRequestException('visibility must be PUBLIC or PRIVATE');
    try {
      return await this.social.save(await this.userId(request), {
        username,
        bio,
        visibility,
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException('username is already taken');
      throw error;
    }
  }

  private async userId(request: Request): Promise<string> {
    if (!this.social.available || !this.auth.available)
      throw this.databaseUnavailable();
    const context = await this.auth.findByToken(readSessionToken(request));
    if (!context) throw new BadRequestException('no active session');
    return context.user.id;
  }

  private async moderator(request: Request): Promise<string> {
    const context = await this.auth.findByToken(readSessionToken(request));
    if (!context) throw new BadRequestException('no active session');
    if (context.user.role !== 'ADMIN' && context.user.role !== 'REVIEWER')
      throw new ForbiddenException('moderator role required');
    return context.user.id;
  }

  private text(value: unknown, field: string): string {
    if (typeof value !== 'string' || !value.trim())
      throw new BadRequestException(`${field} is required`);
    return value.trim();
  }

  private databaseUnavailable(): ServiceUnavailableException {
    return new ServiceUnavailableException('database is not configured');
  }
}

function readSessionToken(request: Request): string {
  const cookie = request.headers.cookie
    ?.split(';')
    .find((item) => item.trim().startsWith('apex_session='));
  return cookie?.trim().slice('apex_session='.length) || '';
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
