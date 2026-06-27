import { getSecret, loadConfig } from "../config/config";

export class GitSyncService {
  public static async commitFileChange(
    filePath: string,
    newContent: string,
    commitMessage: string
  ): Promise<boolean> {
    const config = loadConfig();
    if (!config.git) {
      console.warn("[GitSync] Git configuration is missing. Skipping commit.");
      return false;
    }

    const { provider, repoUrlEnvVar, branch = "main", tokenEnvVar } = config.git;
    if (!repoUrlEnvVar || !tokenEnvVar) {
      console.warn("[GitSync] Git environment variable configs are missing. Skipping commit.");
      return false;
    }

    const repoUrl = repoUrlEnvVar ? getSecret(repoUrlEnvVar) : undefined;
    const token = tokenEnvVar ? getSecret(tokenEnvVar) : undefined;

    if (!repoUrl || !token) {
      console.warn("[GitSync] Git credentials or repository URL not found in environment. Skipping commit.");
      return false;
    }

    if (provider === "github") {
      try {
        const match = repoUrl.match(/github\.com[\/|:]([^\/]+)\/([^\/\.]+)/);
        if (!match) {
          console.warn("[GitSync] Invalid GitHub repository URL format.");
          return false;
        }
        const owner = match[1];
        const repo = match[2];

        // 1. Fetch file's current SHA blob from GitHub
        const fetchUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}?ref=${branch}`;
        const getRes = await fetch(fetchUrl, {
          headers: {
            Authorization: `token ${token}`,
            Accept: "application/vnd.github.v3+json"
          }
        });

        let sha: string | undefined;
        if (getRes.status === 200) {
          const fileData: any = await getRes.json();
          sha = fileData.sha;
        }

        // 2. Put updated base64 encoded content
        const updateUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`;
        const base64Content = Buffer.from(newContent, "utf-8").toString("base64");

        const putRes = await fetch(updateUrl, {
          method: "PUT",
          headers: {
            Authorization: `token ${token}`,
            Accept: "application/vnd.github.v3+json",
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: commitMessage,
            content: base64Content,
            sha,
            branch
          })
        });

        if (putRes.status === 200 || putRes.status === 201) {
          console.log(`[GitSync] Committed file change successfully to ${owner}/${repo} [${branch}]: ${filePath}`);
          return true;
        } else {
          const errData = await putRes.text();
          console.error(`[GitSync] GitHub commit failed with status ${putRes.status}: ${errData}`);
          return false;
        }
      } catch (err: any) {
        console.error("[GitSync] GitHub API request error:", err.message);
        return false;
      }
    } else {
      console.warn(`[GitSync] Git provider ${provider} is not currently supported.`);
      return false;
    }
  }

  public static async getFileContent(filePath: string): Promise<string | null> {
    const config = loadConfig();
    if (!config.git) return null;
    const { provider, repoUrlEnvVar, branch = "main", tokenEnvVar } = config.git;
    if (!repoUrlEnvVar || !tokenEnvVar) return null;

    const repoUrl = getSecret(repoUrlEnvVar);
    const token = getSecret(tokenEnvVar);
    if (!repoUrl || !token) return null;

    if (provider === "github") {
      try {
        const match = repoUrl.match(/github\.com[\/|:]([^\/]+)\/([^\/\.]+)/);
        if (!match) return null;
        const owner = match[1];
        const repo = match[2];

        const fetchUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}?ref=${branch}`;
        const getRes = await fetch(fetchUrl, {
          headers: {
            Authorization: `token ${token}`,
            Accept: "application/vnd.github.v3+json"
          }
        });

        if (getRes.status === 200) {
          const fileData: any = await getRes.json();
          return Buffer.from(fileData.content, "base64").toString("utf-8");
        }
        return null;
      } catch (err: any) {
        console.error("[GitSync] Failed to fetch file content:", err.message);
        return null;
      }
    }
    return null;
  }
}
