"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const index_1 = __importDefault(require("./index"));
async function runMigration() {
    try {
        const schemaPath = path_1.default.join(__dirname, '../../../db/schema.sql');
        console.log(`Reading schema from ${schemaPath}`);
        const sql = fs_1.default.readFileSync(schemaPath, 'utf8');
        console.log('Running migration...');
        await index_1.default.query(sql);
        console.log('Migration completed successfully!');
    }
    catch (error) {
        console.error('Migration failed:', error);
        process.exit(1);
    }
    finally {
        await index_1.default.end();
    }
}
runMigration();
