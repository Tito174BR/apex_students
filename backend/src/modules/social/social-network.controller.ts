import { Throttle } from '@nestjs/throttler';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { EmailVerifiedGuard } from '../auth/email-verified.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { SocialService } from './social.service.js';

type Body_ = Record<string, unknown>;
const uuid = new ParseUUIDPipe();

// Rede social persistida (perfil público, seguir, publicações, comunidades,
// grupos, mensagens e notificações). Controller fino: regras em core/social,
// orquestração no SocialService. Tudo exige sessão.
@Controller('social')
@UseGuards(AuthGuard)
export class SocialNetworkController {
  constructor(private readonly social: SocialService) {}

  // --- Perfil e pessoas
  @Get('me')
  me(@CurrentAccount() account: AuthAccount) {
    return this.social.me(account);
  }

  @Put('me/profile')
  @Throttle(ROUTE_LIMITS.imageUpload)
  updateProfile(@CurrentAccount() account: AuthAccount, @Body() body: Body_) {
    return this.social.updateProfile(account, body ?? {});
  }

  @Put('me/rank')
  updateRank(@CurrentAccount() account: AuthAccount, @Body() body: Body_) {
    return this.social.updateRank(account, body ?? {});
  }

  @Get('people')
  people(
    @CurrentAccount() account: AuthAccount,
    @Query() query: { q?: string; goals?: string },
  ) {
    return this.social.searchPeople(account, query);
  }

  @Get('people/by-handle/:handle')
  personByHandle(
    @CurrentAccount() account: AuthAccount,
    @Param('handle') handle: string,
  ) {
    return this.social.personByHandle(account, handle);
  }

  @Get('people/:id/followers')
  followers(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.connections(account, id, 'followers');
  }

  @Get('people/:id/following')
  following(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.connections(account, id, 'following');
  }

  @Put('follows/:id')
  follow(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.follow(account, id);
  }

  @Delete('follows/:id')
  @HttpCode(204)
  unfollow(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.unfollow(account, id);
  }

  @Post('requests/:id/accept')
  @HttpCode(204)
  acceptRequest(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.respondRequest(account, id, true);
  }

  @Post('requests/:id/decline')
  @HttpCode(204)
  declineRequest(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.respondRequest(account, id, false);
  }

  @Delete('followers/:id')
  @HttpCode(204)
  removeFollower(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.removeFollower(account, id);
  }

  // --- Publicações
  @Get('feed')
  feed(@CurrentAccount() account: AuthAccount) {
    return this.social.feed(account);
  }

  @Get('topics/:topicId/links')
  topicLinks(
    @CurrentAccount() account: AuthAccount,
    @Param('topicId') topicId: string,
  ) {
    return this.social.topicLinks(account, topicId);
  }

  @Get('saved')
  saved(@CurrentAccount() account: AuthAccount) {
    return this.social.saved(account);
  }

  @Get('tags/trending')
  trending(@CurrentAccount() account: AuthAccount) {
    return this.social.trendingTags(account);
  }

  @Post('posts')
  @Throttle(ROUTE_LIMITS.socialPost)
  @UseGuards(EmailVerifiedGuard)
  createPost(@CurrentAccount() account: AuthAccount, @Body() body: Body_) {
    return this.social.createPost(account, body ?? {});
  }

  @Get('posts/:id')
  post(@CurrentAccount() account: AuthAccount, @Param('id', uuid) id: string) {
    return this.social.postThread(account, id);
  }

  @Delete('posts/:id')
  @HttpCode(204)
  deletePost(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.deletePost(account, id);
  }

  @Put('posts/:id/useful')
  @HttpCode(204)
  useful(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.setPostUseful(account, id, true);
  }

  @Delete('posts/:id/useful')
  @HttpCode(204)
  notUseful(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.setPostUseful(account, id, false);
  }

  @Put('posts/:id/saved')
  @HttpCode(204)
  save(@CurrentAccount() account: AuthAccount, @Param('id', uuid) id: string) {
    return this.social.setSaved(account, id, true);
  }

  @Delete('posts/:id/saved')
  @HttpCode(204)
  unsave(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.setSaved(account, id, false);
  }

  @Post('posts/:id/report')
  @Throttle(ROUTE_LIMITS.socialReport)
  @HttpCode(204)
  report(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.report(account, id);
  }

  @Put('posts/:id/accepted')
  @HttpCode(204)
  accept(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
    @Body() body: { commentId?: unknown },
  ) {
    const commentId =
      typeof body?.commentId === 'string' ? body.commentId : null;
    return this.social.setAcceptedAnswer(account, id, commentId);
  }

  @Post('posts/:id/comments')
  @Throttle(ROUTE_LIMITS.socialComment)
  @UseGuards(EmailVerifiedGuard)
  addComment(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
    @Body() body: { body?: unknown },
  ) {
    return this.social.addComment(account, id, body?.body);
  }

  @Delete('comments/:id')
  @HttpCode(204)
  deleteComment(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.deleteComment(account, id);
  }

  @Put('comments/:id/useful')
  @HttpCode(204)
  commentUseful(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.setCommentUseful(account, id, true);
  }

  @Delete('comments/:id/useful')
  @HttpCode(204)
  commentNotUseful(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.setCommentUseful(account, id, false);
  }

  // --- Comunidades
  @Get('communities')
  communities(@CurrentAccount() account: AuthAccount) {
    return this.social.communities(account);
  }

  // BR-SOCIAL-015: aluno com e-mail confirmado cria comunidade (até 3 por conta).
  @Post('communities')
  @UseGuards(EmailVerifiedGuard)
  @Throttle(ROUTE_LIMITS.feedback)
  createCommunity(@CurrentAccount() account: AuthAccount, @Body() body: Body_) {
    return this.social.createCommunity(account, body ?? {});
  }

  // BR-SOCIAL-016: denunciar comunidade ou grupo chega ao painel como feedback.
  @Post('communities/:id/report')
  @Throttle(ROUTE_LIMITS.socialReport)
  @HttpCode(204)
  async reportCommunity(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
    @Body() body: Body_,
  ) {
    await this.social.reportSpace(account, 'community', id, body ?? {});
  }

  @Post('groups/:id/report')
  @Throttle(ROUTE_LIMITS.socialReport)
  @HttpCode(204)
  async reportGroup(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
    @Body() body: Body_,
  ) {
    await this.social.reportSpace(account, 'group', id, body ?? {});
  }

  @Put('communities/:id/membership')
  @HttpCode(204)
  joinCommunity(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.setCommunityMember(account, id, true);
  }

  @Delete('communities/:id/membership')
  @HttpCode(204)
  leaveCommunity(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.setCommunityMember(account, id, false);
  }

  @Get('communities/:id/posts')
  communityPosts(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.communityPosts(account, id);
  }

  // --- Grupos
  @Get('groups')
  groups(@CurrentAccount() account: AuthAccount) {
    return this.social.groups(account);
  }

  @Post('groups')
  @Throttle(ROUTE_LIMITS.groupCreate)
  @UseGuards(EmailVerifiedGuard)
  createGroup(@CurrentAccount() account: AuthAccount, @Body() body: Body_) {
    return this.social.createGroup(account, body ?? {});
  }

  @Get('groups/:id')
  group(@CurrentAccount() account: AuthAccount, @Param('id', uuid) id: string) {
    return this.social.groupDetail(account, id);
  }

  @Patch('groups/:id/images')
  @Throttle(ROUTE_LIMITS.imageUpload)
  groupImages(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
    @Body() body: Body_,
  ) {
    return this.social.updateGroupImages(account, id, body ?? {});
  }

  @Delete('groups/:id')
  @HttpCode(204)
  deleteGroup(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.deleteGroup(account, id);
  }

  @Post('groups/:id/join')
  join(@CurrentAccount() account: AuthAccount, @Param('id', uuid) id: string) {
    return this.social.joinGroup(account, id);
  }

  @Delete('groups/:id/request')
  @HttpCode(204)
  cancelRequest(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.cancelGroupRequest(account, id);
  }

  @Post('groups/:id/leave')
  @HttpCode(204)
  leave(@CurrentAccount() account: AuthAccount, @Param('id', uuid) id: string) {
    return this.social.leaveGroup(account, id);
  }

  @Post('groups/:id/requests/:userId/approve')
  @HttpCode(204)
  approve(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
    @Param('userId', uuid) userId: string,
  ) {
    return this.social.respondGroupRequest(account, id, userId, true);
  }

  @Post('groups/:id/requests/:userId/decline')
  @HttpCode(204)
  decline(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
    @Param('userId', uuid) userId: string,
  ) {
    return this.social.respondGroupRequest(account, id, userId, false);
  }

  @Delete('groups/:id/members/:userId')
  @HttpCode(204)
  removeMember(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
    @Param('userId', uuid) userId: string,
  ) {
    return this.social.removeGroupMember(account, id, userId);
  }

  @Get('groups/:id/posts')
  groupPosts(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.groupPosts(account, id);
  }

  @Get('invites/:code')
  invite(@CurrentAccount() account: AuthAccount, @Param('code') code: string) {
    return this.social.inviteInfo(account, code.slice(0, 40));
  }

  @Post('invites/:code')
  joinByInvite(
    @CurrentAccount() account: AuthAccount,
    @Param('code') code: string,
  ) {
    return this.social.joinByInvite(account, code.slice(0, 40));
  }

  // --- Mensagens
  @Get('conversations')
  conversations(@CurrentAccount() account: AuthAccount) {
    return this.social.conversations(account);
  }

  @Post('conversations/direct/:userId')
  @UseGuards(EmailVerifiedGuard)
  openDirect(
    @CurrentAccount() account: AuthAccount,
    @Param('userId', uuid) userId: string,
  ) {
    return this.social.openDirect(account, userId);
  }

  @Post('conversations/:id/messages')
  @Throttle(ROUTE_LIMITS.socialMessage)
  @UseGuards(EmailVerifiedGuard)
  send(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
    @Body() body: { body?: unknown },
  ) {
    return this.social.sendMessage(account, id, body?.body);
  }

  @Post('conversations/:id/messages/:messageId/report')
  @Throttle(ROUTE_LIMITS.socialReport)
  @HttpCode(204)
  async reportMessage(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
    @Param('messageId', uuid) messageId: string,
    @Body() body: { reason?: unknown },
  ) {
    await this.social.reportMessage(account, id, messageId, body?.reason);
  }

  @Post('conversations/:id/read')
  @HttpCode(204)
  read(@CurrentAccount() account: AuthAccount, @Param('id', uuid) id: string) {
    return this.social.markConversation(account, id, { read: true });
  }

  @Put('conversations/:id/muted')
  @HttpCode(204)
  mute(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
    @Body() body: { muted?: unknown },
  ) {
    return this.social.markConversation(account, id, { muted: body?.muted });
  }

  @Delete('conversations/:id')
  @HttpCode(204)
  clear(@CurrentAccount() account: AuthAccount, @Param('id', uuid) id: string) {
    return this.social.markConversation(account, id, { clear: true });
  }

  // --- Notificações
  @Get('notifications')
  notifications(@CurrentAccount() account: AuthAccount) {
    return this.social.notifications(account);
  }

  @Post('notifications/read-all')
  @HttpCode(204)
  readAll(@CurrentAccount() account: AuthAccount) {
    return this.social.markNotification(account, 'all');
  }

  @Post('notifications/:id/read')
  @HttpCode(204)
  readOne(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.markNotification(account, id);
  }

  @Delete('notifications/:id')
  @HttpCode(204)
  deleteNotification(
    @CurrentAccount() account: AuthAccount,
    @Param('id', uuid) id: string,
  ) {
    return this.social.deleteNotification(account, id);
  }
}
