export type Role = 'CLIENT_ADMIN' | 'CLIENT_MEMBER';

export interface Organisation {
  id: string;
  name: string;
  slug: string;
  domain: string | null;
  industry: string;
  contactEmail: string | null;
  phone: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt?: string;
}

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  fullName?: string;
  email: string;
  role: Role;
  organisationId: string | null;
  status: 'ACTIVE' | 'DEACTIVATED' | 'PENDING';
  jobTitle: string;
  createdAt?: string;
}

export interface Invitation {
  id: string;
  email: string;
  role: Role;
  organisationId: string | null;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';
  expiresAt: string;
  createdAt: string;
  devInviteUrl?: string;
}

export interface ProjectEmployeeAssignment {
  userId: string;
  canUpdateProgress: boolean;
  user?: Pick<User, 'id' | 'firstName' | 'lastName' | 'email' | 'jobTitle'>;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  description: string;
  organisationId: string;
  organisation?: Pick<Organisation, 'id' | 'name' | 'slug' | 'status'>;
  status: 'PLANNING' | 'IN_PROGRESS' | 'ON_HOLD' | 'COMPLETED' | 'ARCHIVED';
  progressPercentage: number;
  startDate: string | null;
  targetDate: string | null;
  assignedEmployees?: ProjectEmployeeAssignment[];
  authorisedClientMemberIds?: string[];
  updatedAt?: string;
}

export interface ProjectStage {
  id: string;
  projectId: string;
  title: string;
  description: string;
  order: number;
  weight: number;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  progressPercentage: number;
  milestoneCounts?: { total: number; completed: number };
}

export interface Milestone {
  id: string;
  projectId: string;
  stageId: string;
  title: string;
  description: string;
  order: number;
  dueDate: string | null;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED';
  completedAt: string | null;
}

export interface ProgressHistoryEntry {
  id: string;
  projectId: string;
  previousProgress: number;
  newProgress: number;
  previousStatus: string | null;
  newStatus: string | null;
  summary: string;
  createdAt: string;
  updatedBy?: Pick<User, 'id' | 'firstName' | 'lastName' | 'role'>;
}

export interface DocumentVersion {
  id: string;
  documentId: string;
  versionNumber: number;
  fileName: string;
  mimeType: string;
  fileSize: number;
  changeNotes: string;
  statusAtVersion: 'SUBMITTED' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  uploadedBy?: Pick<User, 'id' | 'firstName' | 'lastName' | 'role'>;
  approval?: Approval | null;
}

export interface Approval {
  id: string;
  documentId: string;
  documentVersionId: string;
  decision: 'APPROVED' | 'REJECTED';
  comments: string;
  decidedAt: string;
  decidedBy?: Pick<User, 'id' | 'firstName' | 'lastName' | 'role'>;
}

export interface DocumentItem {
  id: string;
  projectId: string;
  title: string;
  description: string;
  category: string;
  currentVersionId: string | null;
  currentVersionNumber: number;
  approvalStatus: 'SUBMITTED' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  requiresApproval: boolean;
  currentVersion?: DocumentVersion | null;
  versions?: DocumentVersion[];
  approvals?: Approval[];
  uploadedBy?: Pick<User, 'id' | 'firstName' | 'lastName' | 'role'>;
  updatedAt: string;
}

export interface FileAttachment {
  s3Key: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
}

export interface ClarificationResponse {
  id: string;
  message: string;
  attachments: FileAttachment[];
  createdAt: string;
  author?: Pick<User, 'id' | 'firstName' | 'lastName' | 'role'>;
}

export interface Clarification {
  id: string;
  projectId: string;
  subject: string;
  description: string;
  category: 'FEEDBACK' | 'CLARIFICATION';
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  status: 'OPEN' | 'IN_REVIEW' | 'RESPONDED' | 'RESOLVED';
  createdAt: string;
  project?: { id: string; code: string; name: string };
  createdBy?: Pick<User, 'id' | 'firstName' | 'lastName' | 'role'>;
  responses?: ClarificationResponse[];
}

export interface Conversation {
  id: string;
  type: 'DIRECT' | 'PROJECT_GROUP';
  projectId: string | null;
  title: string;
  lastMessageAt: string | null;
  lastMessagePreview: string;
  unreadCount?: number;
  project?: { id: string; code: string; name: string } | null;
  participants: Array<{
    userId: string;
    user: Pick<User, 'id' | 'firstName' | 'lastName' | 'email' | 'role' | 'jobTitle'>;
  }>;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  messageType: 'TEXT' | 'FILE' | 'SYSTEM';
  content: string;
  attachments: FileAttachment[];
  createdAt: string;
  sender?: Pick<User, 'id' | 'firstName' | 'lastName' | 'role'>;
}

export interface RecordingItem {
  id: string;
  meetingId: string;
  projectId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  durationSeconds: number;
  status: 'RECORDING' | 'AVAILABLE' | 'FAILED' | 'DELETED';
  createdAt: string;
  meeting?: { id: string; title: string; scheduledStart: string };
  project?: { id: string; code: string; name: string };
}

export interface Meeting {
  id: string;
  projectId: string;
  title: string;
  purpose: string;
  agenda: string;
  scheduledStart: string;
  scheduledEnd: string;
  timezone: string;
  status: 'REQUESTED' | 'CONFIRMED' | 'RESCHEDULED' | 'CANCELLED' | 'COMPLETED';
  livekitRoomName: string;
  notes: string;
  actionItems: Array<{ title: string; assigneeId?: string | null; dueDate?: string | null; completed: boolean }>;
  project?: { id: string; code: string; name: string };
  participants?: Array<{
    userId: string;
    user: Pick<User, 'id' | 'firstName' | 'lastName' | 'email' | 'role'>;
  }>;
  recordings?: RecordingItem[];
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  actionUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  actorRole: string | null;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
  actor?: Pick<User, 'id' | 'firstName' | 'lastName' | 'email' | 'role'> | null;
}

export interface DashboardPayload {
  role: Role;
  organisation?: { id: string; name: string; slug: string } | null;
  summary: Record<string, unknown>;
  projects?: Project[];
  recentProjects?: Project[];
  upcomingMilestones?: Milestone[];
  recentProgressActivity?: ProgressHistoryEntry[];
  recentAuditActivity?: AuditLogItem[];
  upcomingMeetings?: Meeting[];
  recentNotifications?: NotificationItem[];
  pendingActions?: Record<string, unknown>;
}
