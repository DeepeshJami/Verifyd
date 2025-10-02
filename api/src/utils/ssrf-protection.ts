/**
 * SSRF Protection Utilities
 * Prevents Server-Side Request Forgery attacks by validating URLs and IP addresses
 */

import * as dns from 'dns';
import { promisify } from 'util';
import { logger } from './logger';

const dnsLookup = promisify(dns.lookup);

/**
 * Private/internal IP ranges that should be blocked
 */
const PRIVATE_IP_RANGES = [
  // IPv4 private ranges (RFC 1918)
  /^10\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^192\.168\./,
  
  // IPv4 localhost
  /^127\./,
  /^0\.0\.0\.0$/,
  
  // IPv4 link-local (RFC 3927)
  /^169\.254\./,
  
  // IPv4 multicast (RFC 5771)
  /^224\./,
  /^239\./,
  
  // IPv6 localhost
  /^::1$/,
  /^::$/,
  
  // IPv6 private ranges (RFC 4193)
  /^fc00:/,
  /^fd00:/,
  
  // IPv6 link-local (RFC 4291)
  /^fe80:/,
  
  // IPv6 multicast
  /^ff00:/
];

/**
 * Blocked hostnames and domains
 */
const BLOCKED_HOSTNAMES = [
  'localhost',
  'local',
  'internal',
  'private',
  'intranet',
  'corp',
  'lan'
];

/**
 * Blocked TLDs
 */
const BLOCKED_TLDS = [
  '.internal',
  '.local',
  '.localhost',
  '.test',
  '.invalid',
  '.corp',
  '.home'
];

/**
 * Check if an IP address is private/internal
 */
export function isPrivateIP(ip: string): boolean {
  if (!ip) return true; // Block empty/null IPs
  
  // Normalize IPv6 addresses
  const normalizedIP = ip.toLowerCase().replace(/^::ffff:/, '');
  
  return PRIVATE_IP_RANGES.some(range => range.test(normalizedIP));
}

/**
 * Check if a hostname is blocked
 */
export function isBlockedHostname(hostname: string): boolean {
  if (!hostname) return true;
  
  const lowerHostname = hostname.toLowerCase();
  
  // Check exact matches
  if (BLOCKED_HOSTNAMES.includes(lowerHostname)) {
    return true;
  }
  
  // Check TLD matches
  if (BLOCKED_TLDS.some(tld => lowerHostname.endsWith(tld))) {
    return true;
  }
  
  // Check for IP addresses in hostname
  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
    return isPrivateIP(hostname);
  }
  
  // Check for IPv6 addresses in hostname
  if (hostname.includes(':') && !hostname.includes('//')) {
    return isPrivateIP(hostname);
  }
  
  return false;
}

/**
 * Validate URL for SSRF protection
 */
export async function validateUrlForSSRF(url: string): Promise<{
  valid: boolean;
  reason?: string;
  resolvedIPs?: string[];
}> {
  try {
    // Parse URL
    const parsedUrl = new URL(url);
    
    // Only allow HTTP/HTTPS
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      return {
        valid: false,
        reason: `Protocol ${parsedUrl.protocol} is not allowed`
      };
    }
    
    // Check hostname
    const hostname = parsedUrl.hostname;
    
    if (isBlockedHostname(hostname)) {
      return {
        valid: false,
        reason: `Hostname ${hostname} is blocked`
      };
    }
    
    // If hostname is an IP, check it directly
    if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname) || hostname.includes(':')) {
      if (isPrivateIP(hostname)) {
        return {
          valid: false,
          reason: `IP address ${hostname} is in private range`
        };
      }
      return { valid: true, resolvedIPs: [hostname] };
    }
    
    // Resolve DNS to check for private IPs
    try {
      const { address } = await dnsLookup(hostname, { family: 0 });
      const resolvedIPs = Array.isArray(address) ? address : [address];
      
      // Check all resolved IPs
      for (const ip of resolvedIPs) {
        if (isPrivateIP(ip)) {
          return {
            valid: false,
            reason: `Hostname ${hostname} resolves to private IP ${ip}`,
            resolvedIPs
          };
        }
      }
      
      return { valid: true, resolvedIPs };
      
    } catch (dnsError) {
      logger.warn('DNS resolution failed for SSRF check', {
        hostname,
        error: dnsError instanceof Error ? dnsError.message : String(dnsError)
      });
      
      return {
        valid: false,
        reason: `DNS resolution failed for ${hostname}`
      };
    }
    
  } catch (error) {
    return {
      valid: false,
      reason: `Invalid URL: ${error instanceof Error ? error.message : String(error)}`
    };
  }
}

/**
 * Enhanced URL validator that includes SSRF protection
 */
export async function validateUrl(url: string): Promise<boolean> {
  const result = await validateUrlForSSRF(url);
  
  if (!result.valid) {
    logger.warn('URL blocked by SSRF protection', {
      url,
      reason: result.reason,
      resolvedIPs: result.resolvedIPs
    });
  }
  
  return result.valid;
}

/**
 * Create a middleware for webhook URL validation
 */
export function createWebhookUrlValidator() {
  return async (url: string): Promise<{ valid: boolean; error?: string }> => {
    const result = await validateUrlForSSRF(url);
    
    if (!result.valid) {
      logger.warn('Webhook URL validation failed', {
        url,
        reason: result.reason,
        operation: 'webhook_url_validation_failed'
      });
      
      return {
        valid: false,
        error: `Webhook URL validation failed: ${result.reason}`
      };
    }
    
    logger.info('Webhook URL validated successfully', {
      url,
      resolvedIPs: result.resolvedIPs,
      operation: 'webhook_url_validated'
    });
    
    return { valid: true };
  };
}

/**
 * Batch validate multiple URLs
 */
export async function validateUrls(urls: string[]): Promise<{
  valid: string[];
  invalid: Array<{ url: string; reason: string }>;
}> {
  const valid: string[] = [];
  const invalid: Array<{ url: string; reason: string }> = [];
  
  const results = await Promise.allSettled(
    urls.map(url => validateUrlForSSRF(url))
  );
  
  results.forEach((result, index) => {
    const url = urls[index];
    
    if (result.status === 'fulfilled' && result.value.valid) {
      valid.push(url);
    } else {
      const reason = result.status === 'fulfilled' 
        ? result.value.reason || 'Unknown validation error'
        : `Validation error: ${result.reason}`;
      invalid.push({ url, reason });
    }
  });
  
  return { valid, invalid };
}

/**
 * Check if URL uses a safe port
 */
export function isSafePort(port: number): boolean {
  // Block common internal service ports
  const blockedPorts = [
    22,    // SSH
    23,    // Telnet
    25,    // SMTP
    53,    // DNS
    110,   // POP3
    143,   // IMAP
    993,   // IMAPS
    995,   // POP3S
    1433,  // SQL Server
    1521,  // Oracle
    3306,  // MySQL
    3389,  // RDP
    5432,  // PostgreSQL
    5984,  // CouchDB
    6379,  // Redis
    8080,  // Common alt HTTP
    9200,  // Elasticsearch
    11211, // Memcached
    27017  // MongoDB
  ];
  
  // Only allow standard web ports and some common alternatives
  const allowedPorts = [80, 443, 8000, 8001, 8443, 9000, 9001];
  
  return allowedPorts.includes(port) && !blockedPorts.includes(port);
}

export default {
  isPrivateIP,
  isBlockedHostname,
  validateUrlForSSRF,
  validateUrl,
  createWebhookUrlValidator,
  validateUrls,
  isSafePort
};
