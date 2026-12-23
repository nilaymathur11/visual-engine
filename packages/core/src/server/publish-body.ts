import type { SanitizedDraftComment } from "./security";

export interface PullRequestBodyInput {
  note?: string;
  authorName?: string;
  comments?: SanitizedDraftComment[];
  tenant: string;
  baseBranch: string;
  files: string[];
}

/**
 * Builds the pull request body. The note comes first, then the editor name
 * and draft comments, then the file list.
 */
export function buildPullRequestBody(input: PullRequestBodyInput): string {
  const sections: string[] = [];
  const note = (input.note || "").trim();
  const authorName = (input.authorName || "").trim();
  const comments = input.comments || [];

  if (note) sections.push(note);
  if (authorName) sections.push(`Edited by: ${authorName}`);
  if (comments.length > 0) {
    const lines = comments.map((comment) => {
      const element = comment.element ? `[${comment.element}] ` : "";
      const author = comment.author ? ` (by ${comment.author})` : "";
      return `- ${element}${comment.text}${author}`;
    });
    sections.push(`Draft comments:\n${lines.join("\n")}`);
  }

  sections.push(
    `Automated visual edits from VisualEngine.\n\nTenant: ${input.tenant}\nTarget branch: ${input.baseBranch}\n\nFiles:\n${input.files
      .map((file) => `- ${file}`)
      .join("\n")}`
  );

  return sections.join("\n\n");
}
