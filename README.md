# SyncDoc

SyncDoc is a real-time collaborative document editing platform that allows multiple users to create, edit, and manage documents simultaneously.

## Project Overview

The platform supports collaborative document editing with real-time synchronization, structured document representation, conflict handling, authentication, and document version history.

## Core Features

- Real-time collaborative document editing.
- Multiple users working on the same document.
- Yjs-based synchronization and CRDT support.
- AST-based document representation.
- Concurrent update handling.
- User authentication.
- Document version history.
- Document transformation and export.

## Technology Stack

- **Frontend:** React
- **Backend:** Node.js and Express
- **Database:** MongoDB and Mongoose
- **Real-time Synchronization:** Yjs and WebSocket
- **Document Representation:** Abstract Syntax Tree (AST)

## Project Modules

### 1. Synchronization Engine
Responsible for real-time communication, collaborative updates, concurrent editing, and document synchronization.

### 2. AST and Database
Responsible for structured document representation, database storage, validation, and recursive document operations.

### 3. Frontend Editor
Responsible for the document browser, block editor, collaborative editing interface, user presence, and cursors.

### 4. Transformation and API
Responsible for backend APIs, document transformation, export functionality, and security.

## Repository Structure

SyncDoc/
  backend/
  frontend/
  docs/
    synchronization-engine.md
  README.md
  .gitignore

## Synchronization Engine Documentation

Refer to [Synchronization Engine Documentation](docs/synchronization-engine.md).

## Project Status

Project foundation and initial synchronization module documentation are in progress.
