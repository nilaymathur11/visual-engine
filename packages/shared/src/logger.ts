export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3
}

export class VisualEngineLogger {
  private level: LogLevel = LogLevel.INFO;
  private namespace: string;

  constructor(namespace: string) {
    this.namespace = namespace;
    const envLevel = process.env.VE_LOG_LEVEL;
    if (envLevel) {
      const parsed = LogLevel[envLevel.toUpperCase() as keyof typeof LogLevel];
      if (parsed !== undefined) {
        this.level = parsed;
      }
    }
  }

  private log(level: LogLevel, message: string, meta?: any): void {
    if (level < this.level) return;

    const logPayload = {
      timestamp: new Date().toISOString(),
      level: LogLevel[level],
      namespace: this.namespace,
      message,
      ...(meta ? { metadata: meta } : {})
    };

    const outString = JSON.stringify(logPayload);
    if (level >= LogLevel.ERROR) {
      console.error(outString);
    } else if (level === LogLevel.WARN) {
      console.warn(outString);
    } else {
      console.log(outString);
    }
  }

  public debug(message: string, meta?: any): void {
    this.log(LogLevel.DEBUG, message, meta);
  }

  public info(message: string, meta?: any): void {
    this.log(LogLevel.INFO, message, meta);
  }

  public warn(message: string, meta?: any): void {
    this.log(LogLevel.WARN, message, meta);
  }

  public error(message: string, meta?: any): void {
    this.log(LogLevel.ERROR, message, meta);
  }
}

export const createLogger = (namespace: string) => new VisualEngineLogger(namespace);
