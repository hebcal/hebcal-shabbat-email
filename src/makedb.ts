import fs from 'node:fs';
import mysql, {
  Connection,
  ConnectionOptions,
  QueryOptions,
  RowDataPacket,
  SslOptions,
} from 'mysql2';
import {Logger} from 'pino';

export const LOGDIR = '/var/log/hebcal-email';

/**
 * Wraps a MySQL connection in promises
 */
export class MysqlDb {
  private readonly connection: Connection;
  constructor(logger: Logger, config: ConnectionOptions) {
    const connURL = `mysql://${config.user}@${config.host}:${config.port}/${config.database}`;
    logger.info(`Connecting to ${connURL}`);
    const connection = mysql.createConnection(config);
    connection.connect(err => {
      if (err) {
        logger.fatal(err, `Cannot connect to ${connURL}`);
        throw err;
      }
      logger.debug('MysqlDb: connected as id ' + connection.threadId);
    });
    this.connection = connection;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query(sql: string, values?: any[]): Promise<RowDataPacket[]> {
    return new Promise((resolve, reject) => {
      const qopts: QueryOptions = {sql};
      if (values) {
        qopts.values = values;
      }
      this.connection.query<RowDataPacket[]>(qopts, (err, rows) => {
        if (err) {
          reject(err);
        } else {
          resolve(rows);
        }
      });
    });
  }
  close(): Promise<boolean> {
    return new Promise((resolve, reject) => {
      this.connection.end(err => {
        if (err) {
          reject(err);
        } else {
          resolve(true);
        }
      });
    });
  }
}

/**
 * Maps `hebcal.mysql.tls` to mysql2's `ssl` option. The values are the ones
 * hebcal-api-go accepts, since both read the same INI file, except
 * `preferred`: mysql2 cannot fall back to plaintext if the server lacks TLS.
 * - unset or `false`: no TLS
 * - `skip-verify`: TLS, without checking the server's certificate
 * - `true`: TLS, checking the certificate and host name against the system CAs
 *
 * Anything else throws, so that a typo can't silently turn TLS off.
 */
export function mysqlSslOptions(value: string | boolean | undefined): SslOptions | undefined {
  // the INI parser turns a bare true/false into a boolean
  const tls = String(value ?? '')
    .trim()
    .toLowerCase();
  switch (tls) {
    case '':
    case 'false':
      return undefined;
    case 'skip-verify':
      return {rejectUnauthorized: false};
    case 'true':
      return {rejectUnauthorized: true, verifyIdentity: true};
    default:
      throw new Error(`Unsupported hebcal.mysql.tls "${tls}": use true, skip-verify or false`);
  }
}

export function makeDb(logger: Logger, iniConfig: Record<string, string>): MysqlDb {
  const host = iniConfig['hebcal.mysql.host'];
  const port = +iniConfig['hebcal.mysql.port'] || 3306;
  const user = iniConfig['hebcal.mysql.user'];
  const password = iniConfig['hebcal.mysql.password'];
  const database = iniConfig['hebcal.mysql.dbname'];
  const connectionConfig: ConnectionOptions = {
    host,
    port,
    user,
    password,
    database,
    ssl: mysqlSslOptions(iniConfig['hebcal.mysql.tls']),
  };
  return new MysqlDb(logger, connectionConfig);
}

/**
 * Returns directory name if it exists, else '.' for current working directory
 */
export function dirIfExistsOrCwd(dir: string): Promise<string> {
  return new Promise(resolve => {
    fs.stat(dir, (err, stats) => {
      if (err) {
        return resolve('.');
      }
      if (!stats?.isDirectory()) {
        return resolve('.');
      }
      return resolve(dir);
    });
  });
}
