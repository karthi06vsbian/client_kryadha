# Role Mapping & Database Schema Design

This document maps the **current** role/access structure in [`backend/prisma/schema.prisma`](backend/prisma/schema.prisma) and [`backend/src/db.ts`](backend/src/db.ts), and proposes a **normalized RBAC + scoped role-mapping schema** with graph views.

---

## 1. Current State vs. Suggested Design

### What exists today
- `users.roleId -> roles.id`: each `User` has **one** `Role` (`ADMIN`, `FOUNDER`, `CHIEF`, `TEAM_LEADER`, `WORKER`).
- `roles.permissions` is stored as a `Json` array, intersected at runtime against the hardcoded `roles` map in `backend/src/db.ts`.
- **Scope** is split across multiple tables (`teams.chiefId`, `teams.leaderId`, `team_members`, `projects.chiefId`, `projects.leadId`, `project_teams`, `tasks.assigneeId`).

### Suggested DB schema design
1. **Normalize permissions (`permissions` + `role_permissions`)**: replace `roles.permissions` (`Json`) with relational rows so permissions have foreign keys, descriptions, and clean auditability.
2. **Add a `user_roles` mapping table**: decouples identity (`users`) from authorization (`roles`), enabling optional **team/project scoping**, **multi-role assignments**, and **expiring/delegated access** without breaking `users`.
3. **Model role ceiling vs. active grants (`role_permissions.maxAllowed` or `role_hierarchy`)**: preserves your existing rule in `admin.ts` where an Admin can toggle permissions for a role only within its allowed ceiling.

---

## 2. Role, Permission & Scope Graph (Logical Mapping)

```mermaid
flowchart LR
    %% Actors / Users
    U["User (users)"]

    %% Mapping Layer
    UR["UserRole (user_roles): userId, roleId, teamId?, projectId?"]

    %% Role Layer
    R["Role (roles)"]
    R_ADM["ADMIN"]
    R_FND["FOUNDER"]
    R_CHF["CHIEF"]
    R_LED["TEAM_LEADER"]
    R_WRK["WORKER"]

    %% Permission Layer
    RP["RolePermission (role_permissions): roleId, permissionId, enabled"]
    P_ADM(["admin"])
    P_SEC(["security"])
    P_GLB(["global"])
    P_PRJ(["projects"])
    P_ASG(["assign"])
    P_REV(["review"])
    P_SUP(["supervise"])
    P_AWD(["award"])
    P_WRK(["work"])

    %% Scope Layer
    SC_GLB{{"Global Scope"}}
    SC_TM{{"Team Scope (teams)"}}
    SC_PRJ{{"Project Scope (projects)"}}
    SC_TSK{{"Task Scope (tasks)"}}

    %% User -> Mapping -> Role
    U -->|has 1..N| UR
    UR -->|maps to| R
    R --- R_ADM
    R --- R_FND
    R --- R_CHF
    R --- R_LED
    R --- R_WRK

    %% Role -> Permissions
    R -->|via| RP
    R_ADM --> P_ADM & P_SEC
    R_FND --> P_GLB & P_PRJ & P_ASG & P_REV & P_SUP & P_AWD
    R_CHF --> P_ASG & P_REV & P_SUP & P_AWD & P_WRK
    R_LED --> P_ASG & P_REV & P_WRK
    R_WRK --> P_WRK

    %% Scope Edges
    UR -.->|teamId = NULL, projectId = NULL| SC_GLB
    UR -.->|teamId| SC_TM
    UR -.->|projectId| SC_PRJ
    SC_TM -->|project_teams| SC_PRJ
    SC_TM -->|tasks.teamId| SC_TSK
    SC_PRJ -->|tasks.projectId| SC_TSK
```

---

## 3. Suggested Entity-Relationship Graph (DB Schema)

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : "assigned"
    ROLES ||--o{ USER_ROLES : "granted_via"
    ROLES ||--o{ ROLE_PERMISSIONS : "has"
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : "mapped_in"
    ROLES ||--o{ ROLE_HIERARCHY : "parent_of"
    ROLES ||--o{ ROLE_HIERARCHY : "child_of"

    TEAMS ||--o{ USER_ROLES : "scopes_team"
    PROJECTS ||--o{ USER_ROLES : "scopes_project"
    TEAMS ||--o{ PROJECT_TEAMS : "links"
    PROJECTS ||--o{ PROJECT_TEAMS : "links"
    TEAMS ||--o{ TASKS : "owns"
    PROJECTS ||--o{ TASKS : "contains"
    USERS ||--o{ TASKS : "assigned_to"

    USERS {
        int id PK
        string employeeId UK
        string username UK
        string email UK
        boolean active
    }

    ROLES {
        int id PK
        string name UK "ADMIN | FOUNDER | CHIEF | TEAM_LEADER | WORKER"
        string scopeType "GLOBAL | TEAM | PROJECT"
        int rank "Hierarchy order"
        boolean isSystem
    }

    PERMISSIONS {
        int id PK
        string code UK "admin, security, global, projects, assign, review, supervise, award, work"
        string resource "user | team | project | task | audit"
        string action "manage | read | write | approve"
    }

    ROLE_PERMISSIONS {
        int id PK
        int roleId FK
        int permissionId FK
        boolean isCeiling "Max allowed capability for role"
        boolean isEnabled "Currently active toggle"
    }

    ROLE_HIERARCHY {
        int parentRoleId PK,FK
        int childRoleId PK,FK
    }

    USER_ROLES {
        int id PK
        int userId FK
        int roleId FK
        int teamId FK "Nullable: scopes role to a Team"
        int projectId FK "Nullable: scopes role to a Project"
        int assignedById FK
        datetime expiresAt "Nullable: temporary delegation"
    }

    TEAMS {
        int id PK
        string name UK
        string status
    }

    PROJECTS {
        int id PK
        string code UK
        string status
    }

    PROJECT_TEAMS {
        int id PK
        int projectId FK
        int teamId FK
    }

    TASKS {
        int id PK
        int projectId FK
        int teamId FK
        int assigneeId FK
    }
```

---

## 4. Text / ASCII Graph (Quick Reference)

```text
                       [users]
                          |
                          | 1 : N
                          v
                    [user_roles] ----------------------------+
                     |    |    \                             |
        +------------+    |     +---------------+            |
        | (roleId)        | (teamId?)           | (projectId?)
        v                 v                     v            v
     [roles]           [teams] <----------> [projects]   [expiresAt]
     /     \                     (project_teams)
    /       \
   | (1:N)   +--> [role_hierarchy] (parentRoleId -> childRoleId)
   v
[role_permissions] (isCeiling, isEnabled)
   |
   | (N:1)
   v
[permissions] (code, resource, action)


Role -> Scope & Permission Matrix
-----------------------------------------------------------------------
ADMIN       [Global]        -> admin, security              (no task/project access)
FOUNDER     [Global]        -> global, projects, assign, review, supervise, award
CHIEF       [Team/Project]  -> assign, review, supervise, award, work
TEAM_LEADER [Team/Project]  -> assign, review, work
WORKER      [Team/Task]     -> work
```

---

## 5. Suggested Prisma Schema Addition (`backend/prisma/schema.prisma`)

```prisma
enum RoleScope {
  GLOBAL
  TEAM
  PROJECT
}

model Role {
  id              Int              @id @default(autoincrement())
  name            String           @unique
  scopeType       RoleScope        @default(TEAM)
  rank            Int              @default(0)
  isSystem        Boolean          @default(true)
  createdAt       DateTime         @default(now())
  updatedAt       DateTime         @updatedAt
  rolePermissions RolePermission[]
  userRoles       UserRole[]
  parentLinks     RoleHierarchy[]  @relation("RoleParent")
  childLinks      RoleHierarchy[]  @relation("RoleChild")

  @@map("roles")
}

model Permission {
  id              Int              @id @default(autoincrement())
  code            String           @unique
  resource        String
  action          String
  description     String?
  rolePermissions RolePermission[]

  @@map("permissions")
}

model RolePermission {
  id           Int        @id @default(autoincrement())
  roleId       Int
  permissionId Int
  isCeiling    Boolean    @default(true)
  isEnabled    Boolean    @default(true)
  role         Role       @relation(fields: [roleId], references: [id], onDelete: Cascade)
  permission   Permission @relation(fields: [permissionId], references: [id], onDelete: Cascade)

  @@unique([roleId, permissionId])
  @@index([permissionId])
  @@map("role_permissions")
}

model RoleHierarchy {
  parentRoleId Int
  childRoleId  Int
  parentRole   Role @relation("RoleParent", fields: [parentRoleId], references: [id], onDelete: Cascade)
  childRole    Role @relation("RoleChild", fields: [childRoleId], references: [id], onDelete: Cascade)

  @@id([parentRoleId, childRoleId])
  @@map("role_hierarchy")
}

model UserRole {
  id           Int       @id @default(autoincrement())
  userId       Int
  roleId       Int
  teamId       Int?
  projectId    Int?
  assignedById Int?
  expiresAt    DateTime?
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt
  user         User      @relation("UserRoleUser", fields: [userId], references: [id], onDelete: Cascade)
  role         Role      @relation(fields: [roleId], references: [id])
  team         Team?     @relation(fields: [teamId], references: [id], onDelete: Cascade)
  project      Project?  @relation(fields: [projectId], references: [id], onDelete: Cascade)
  assignedBy   User?     @relation("UserRoleAssigner", fields: [assignedById], references: [id], onDelete: SetNull)

  @@unique([userId, roleId, teamId, projectId])
  @@index([userId])
  @@index([roleId])
  @@index([teamId])
  @@index([projectId])
  @@map("user_roles")
}
```

### Key Design Notes
- **Unique constraint caveat in MySQL**: MySQL treats `NULL` values as distinct in composite `UNIQUE` indexes (`[userId, roleId, teamId, projectId]`). Enforce single global role assignment in application logic (or store a sentinel/generated `scopeKey` string such as `"GLOBAL"`, `"TEAM:12"`, `"PROJECT:4"` and index `@@unique([userId, roleId, scopeKey])`).
- **Migration path from current schema**: Keep `users.roleId` temporarily during migration, backfill `user_roles` from `users.roleId`, `teams.chiefId`, `teams.leaderId`, and `team_members`, then update `context()` in `backend/src/db.ts` to read from `user_roles` + `role_permissions`.
