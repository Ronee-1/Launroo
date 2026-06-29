"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.encrypt = encrypt;
exports.decrypt = decrypt;
const crypto_1 = __importDefault(require("crypto"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const ALGORITHM = 'aes-256-cbc';
const ENCRYPTION_KEY = crypto_1.default.scryptSync(process.env.ENCRYPTION_KEY || 'default_secret_key', 'salt', 32);
const IV_LENGTH = 16;
/**
 * Encrypts a string using AES-256-CBC.
 * Compliant with UU PDP No. 27 Tahun 2022 for data at rest protection.
 */
function encrypt(text) {
    const iv = crypto_1.default.randomBytes(IV_LENGTH);
    const cipher = crypto_1.default.createCipheriv(ALGORITHM, ENCRYPTION_KEY, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    // Prepend IV to the encrypted string (IV:EncryptedData)
    return iv.toString('hex') + ':' + encrypted;
}
/**
 * Decrypts a string using AES-256-CBC.
 */
function decrypt(text) {
    const textParts = text.split(':');
    const ivStr = textParts.shift();
    if (!ivStr)
        throw new Error('Invalid encrypted text format');
    const iv = Buffer.from(ivStr, 'hex');
    const encryptedText = Buffer.from(textParts.join(':'), 'hex');
    const decipher = crypto_1.default.createDecipheriv(ALGORITHM, ENCRYPTION_KEY, iv);
    let decrypted = decipher.update(encryptedText);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString('utf8');
}
