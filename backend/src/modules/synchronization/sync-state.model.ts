import mongoose, { Schema } from "mongoose";

interface ISyncState {
  documentId: string;
  state: Buffer;
  initialized: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const syncStateSchema = new Schema<ISyncState>(
  {
    documentId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    state: {
      type: Buffer,
      required: true,
    },
    initialized: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

const SyncState = mongoose.model<ISyncState>(
  "SyncState",
  syncStateSchema
);

export default SyncState;