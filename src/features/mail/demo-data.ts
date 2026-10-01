import type { Account } from '../auth/types';

export interface MailMessage {
  emailId: number;
  accountId: number;
  type: number;
  unread: number;
  createTime: string;
  sendEmail: string;
  toEmail?: string;
  name: string;
  subject: string;
  content: string;
  text?: string;
  listText?: string;
  isStar: number;
  status?: number;
  attList?: Array<{ attId: number; name: string; filename?: string; fileName?: string; size: number; key: string }>;
}

export const demoAccounts: Account[] = [
  { accountId: 11, email: 'hello@northstar.studio', name: 'Northstar Studio', allReceive: 0, isTop: 1 },
  { accountId: 12, email: 'notes@cloudmail.demo', name: 'Private notes', allReceive: 0, isTop: 0 },
];

export const demoInbox: MailMessage[] = [
  {
    emailId: 108,
    accountId: 11,
    type: 0,
    unread: 0,
    createTime: new Date(Date.now() - 1000 * 60 * 9).toISOString(),
    sendEmail: 'maya@atelier-north.co',
    name: 'Maya Chen',
    subject: 'The spring collection is ready for your review',
    content: '<h2>A first look at the spring collection</h2><p>Hi Alex,</p><p>We have brought the new pieces together in a quieter palette. The final photography is ready for review, along with the updated product notes.</p><p>Could you take a look before Thursday? I would love your thoughts on the opening story and the two new material studies.</p><p>Warmly,<br>Maya</p>',
    text: 'We have brought the new pieces together in a quieter palette. The final photography is ready for review.',
    isStar: 1,
    attList: [{ attId: 501, name: 'spring-lookbook.pdf', fileName: 'spring-lookbook.pdf', size: 2_340_000, key: 'demo' }],
  },
  {
    emailId: 107,
    accountId: 11,
    type: 0,
    unread: 0,
    createTime: new Date(Date.now() - 1000 * 60 * 55).toISOString(),
    sendEmail: 'hello@figma.com',
    name: 'Figma Community',
    subject: 'Your weekly design inspiration',
    content: '<h2>Small things, thoughtfully made</h2><p>This week: editorial landing pages, considered typography and useful details from the community.</p><p>Open your saved list to see the collection.</p>',
    text: 'This week: editorial landing pages, considered typography and useful details from the community.',
    isStar: 0,
  },
  {
    emailId: 106,
    accountId: 11,
    type: 0,
    unread: 1,
    createTime: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(),
    sendEmail: 'jordan@fieldwork.co',
    name: 'Jordan Lee',
    subject: 'Notes from our studio session',
    content: '<h2>Thanks for today</h2><p>Hi Alex,</p><p>I pulled together the notes from this morning and added a few references for the next round. The most useful direction was keeping the layouts spacious and letting the photography carry the story.</p><p>Let me know if I missed anything.</p><p>Jordan</p>',
    text: 'I pulled together the notes from this morning and added a few references for the next round.',
    isStar: 0,
  },
  {
    emailId: 105,
    accountId: 11,
    type: 0,
    unread: 1,
    createTime: new Date(Date.now() - 1000 * 60 * 60 * 6).toISOString(),
    sendEmail: 'updates@linear.app',
    name: 'Linear Updates',
    subject: 'Your team had a focused week',
    content: '<h2>A focused week</h2><p>Your team closed 12 issues and moved 4 projects forward. See the weekly digest in your workspace.</p>',
    text: 'Your team closed 12 issues and moved 4 projects forward.',
    isStar: 0,
  },
  {
    emailId: 104,
    accountId: 12,
    type: 0,
    unread: 0,
    createTime: new Date(Date.now() - 1000 * 60 * 60 * 22).toISOString(),
    sendEmail: 'sam@copperandpine.com',
    name: 'Sam Rivera',
    subject: 'Updated estimate attached',
    content: '<h2>Updated estimate</h2><p>Hi Alex,</p><p>I made the small adjustments we discussed and attached the revised estimate. The timeline still looks comfortable for the end of the month.</p><p>Best,<br>Sam</p>',
    text: 'I made the small adjustments we discussed and attached the revised estimate.',
    isStar: 0,
    attList: [{ attId: 502, name: 'estimate-v3.xlsx', fileName: 'estimate-v3.xlsx', size: 734_000, key: 'demo' }],
  },
];

export const demoSent: MailMessage[] = [
  {
    emailId: 203,
    accountId: 11,
    type: 1,
    unread: 1,
    createTime: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
    sendEmail: 'hello@northstar.studio',
    toEmail: 'maya@atelier-north.co',
    name: 'Alex Morgan',
    subject: 'Re: The spring collection is ready for your review',
    content: '<p>Hi Maya,</p><p>This is looking lovely. I will send through a few notes tomorrow morning.</p><p>Alex</p>',
    text: 'This is looking lovely. I will send through a few notes tomorrow morning.',
    isStar: 0,
    status: 2,
  },
  {
    emailId: 202,
    accountId: 11,
    type: 1,
    unread: 1,
    createTime: new Date(Date.now() - 1000 * 60 * 60 * 4).toISOString(),
    sendEmail: 'hello@northstar.studio',
    toEmail: 'jordan@fieldwork.co',
    name: 'Alex Morgan',
    subject: 'Re: Notes from our studio session',
    content: '<p>Thanks for pulling these together, Jordan.</p>',
    text: 'Thanks for pulling these together, Jordan.',
    isStar: 0,
    status: 2,
  },
];
