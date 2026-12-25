import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

import {
  DocsConsumptionError,
  verifyDocsConsumption,
} from "./docs-consumption";

const sha256 = (bytes: Uint8Array | string) =>
  createHash("sha256").update(bytes).digest("hex");

type Entry = Record<string, unknown> & { readonly url: string };

/** Producer examples of the external-link contract; v2 only adds to v1. */
const contract = (name: string): Entry[] =>
  JSON.parse(
    readFileSync(
      new URL(`../../../tests/docs-contract/${name}.json`, import.meta.url),
      "utf8"
    )
  );
const recordsV1 = contract("records.v1");
const recordsV2 = contract("records.v2");
const unavailableV1 = contract("unavailable.v1");
const unavailableV2 = contract("unavailable.v2");

const errorFrom = (action: () => unknown): DocsConsumptionError => {
  try {
    action();
  } catch (error) {
    if (error instanceof DocsConsumptionError) return error;
    throw error;
  }
  throw new Error("Expected the Docs snapshot to be refused");
};

/** A complete committed snapshot: records, unavailable candidates and one preview. */
function snapshot(schemaVersion: unknown) {
  const root = mkdtempSync(join(tmpdir(), "docs-consumption-versions-"));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const source = "content/articles/example.mdx";
  mkdirSync(join(root, "content/articles"), { recursive: true });
  mkdirSync(join(root, "derived/article-previews"), { recursive: true });
  writeFileSync(join(root, source), "Authored source");
  git("init");
  git("add", "content");
  git(
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.com",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-m",
    "Canonical source"
  );
  const png = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(png);
  png.writeUInt32BE(1200, 16);
  png.writeUInt32BE(630, 20);
  const image = `derived/article-previews/${sha256(png)}.png`;
  writeFileSync(join(root, image), png);
  const preview = {
    sourcePath: source,
    sourceSha256: sha256("Authored source"),
    imagePath: image,
    sha256: sha256(png),
    bytes: png.length,
    width: 1200,
    height: 630,
    mediaType: "image/png",
  };
  const write = (path: string, value: unknown) =>
    writeFileSync(join(root, path), JSON.stringify(value));
  write("derived/article-previews.json", {
    schemaVersion: 1,
    records: [preview],
  });
  // A converged v2 snapshot still carries the v1 entries that did not change.
  const v2 = schemaVersion === 2;
  const records = v2 ? [...recordsV1, ...recordsV2] : recordsV1;
  const unavailable = v2 ? [...unavailableV1, ...unavailableV2] : unavailableV1;
  write("derived/external-links.json", records);
  write("derived/external-links-unavailable.json", unavailable);
  const marker: Record<string, unknown> = {
    schemaVersion,
    canonicalTree: git("rev-parse", "HEAD:content"),
    engine: { revision: "a".repeat(40), runId: "123" },
    externalLinks: {
      candidates: records.length + unavailable.length,
      successful: records.length,
      unavailable: unavailable.length,
    },
  };
  /** Attest the bytes that are on disk now, like the Docs producer does. */
  const attest = () => {
    marker["artifacts"] = [
      "derived/article-previews.json",
      image,
      "derived/external-links-unavailable.json",
      "derived/external-links.json",
    ].map((path) => ({ path, sha256: sha256(readFileSync(join(root, path))) }));
  };
  const save = () => write("derived/site-consumption.json", marker);
  const setUnavailable = (value: unknown) => {
    write("derived/external-links-unavailable.json", value);
    attest();
    save();
  };
  attest();
  save();
  return { root, source, preview, marker, write, attest, save, setUnavailable };
}

type Snapshot = ReturnType<typeof snapshot>;
const using = (schemaVersion: unknown, run: (docs: Snapshot) => void) => {
  const docs = snapshot(schemaVersion);
  try {
    run(docs);
  } finally {
    rmSync(docs.root, { recursive: true, force: true });
  }
};

/** Each change breaks exactly one gate; the code names the gate that refused it. */
const tampering: [string, string, (docs: Snapshot) => void][] = [
  [
    "artifact bytes changed after attestation",
    "artifact-bytes-mismatch",
    (docs) => docs.write("derived/external-links.json", []),
  ],
  [
    "unavailable bytes changed after attestation",
    "artifact-bytes-mismatch",
    (docs) => docs.write("derived/external-links-unavailable.json", []),
  ],
  [
    "canonicalTree of another content tree",
    "canonical-tree-mismatch",
    (docs) => {
      docs.marker["canonicalTree"] = "b".repeat(40);
      docs.save();
    },
  ],
  [
    "missing canonicalTree",
    "canonical-tree-mismatch",
    (docs) => {
      delete docs.marker["canonicalTree"];
      docs.save();
    },
  ],
  [
    "canonical content edited after the commit",
    "canonical-content-dirty",
    (docs) => writeFileSync(join(docs.root, docs.source), "Edited"),
  ],
  [
    "untracked canonical content",
    "canonical-content-dirty",
    (docs) =>
      writeFileSync(join(docs.root, "content/articles/untracked.mdx"), "New"),
  ],
  [
    "candidate counts that do not add up",
    "candidate-coverage-invalid",
    (docs) => {
      docs.marker["externalLinks"] = {
        candidates: 9,
        successful: 1,
        unavailable: 1,
      };
      docs.save();
    },
  ],
  [
    "missing candidate counts",
    "candidate-coverage-invalid",
    (docs) => {
      delete docs.marker["externalLinks"];
      docs.save();
    },
  ],
  [
    "consumed artifact left out of the attestation",
    "artifact-unattested",
    (docs) => {
      (docs.marker["artifacts"] as unknown[]).pop();
      docs.save();
    },
  ],
  [
    "missing artifact digests",
    "artifact-entry-invalid",
    (docs) => {
      delete docs.marker["artifacts"];
      docs.save();
    },
  ],
  [
    "malformed artifact digest",
    "artifact-entry-invalid",
    (docs) => {
      (docs.marker["artifacts"] as { sha256: string }[])[0]!.sha256 = "skip";
      docs.save();
    },
  ],
  [
    "attested preview of an older article source",
    "preview-source-mismatch",
    (docs) => {
      docs.write("derived/article-previews.json", {
        schemaVersion: 1,
        records: [{ ...docs.preview, sourceSha256: "f".repeat(64) }],
      });
      docs.attest();
      docs.save();
    },
  ],
  [
    "attested preview without sourceSha256",
    "preview-source-mismatch",
    (docs) => {
      docs.write("derived/article-previews.json", {
        schemaVersion: 1,
        records: [{ ...docs.preview, sourceSha256: undefined }],
      });
      docs.attest();
      docs.save();
    },
  ],
  [
    "missing success manifest",
    "artifact-missing",
    (docs) => rmSync(join(docs.root, "derived/external-links.json")),
  ],
  [
    "URL that is both successful and unavailable",
    "unavailable-candidate-invalid",
    (docs) =>
      docs.setUnavailable([{ ...unavailableV1[0], url: recordsV1[0]!.url }]),
  ],
  [
    "failure outside the contract",
    "unavailable-candidate-invalid",
    (docs) =>
      docs.setUnavailable([{ ...unavailableV1[0], failure: "unknown" }]),
  ],
  [
    "provider response body in an unavailable candidate",
    "unavailable-candidate-invalid",
    (docs) => docs.setUnavailable([{ ...unavailableV1[0], body: "<html>" }]),
  ],
  [
    "stage outside the contract",
    "unavailable-candidate-invalid",
    (docs) => docs.setUnavailable([{ ...unavailableV1[0], stage: "extract" }]),
  ],
  [
    "unavailable URL with credentials",
    "unavailable-candidate-invalid",
    (docs) =>
      docs.setUnavailable([
        { ...unavailableV1[0], url: "https://user:secret@example.com/" },
      ]),
  ],
  [
    "missing attestation",
    "attestation-missing",
    (docs) => rmSync(join(docs.root, "derived/site-consumption.json")),
  ],
  [
    "unparsable attestation",
    "attestation-malformed",
    (docs) =>
      writeFileSync(join(docs.root, "derived/site-consumption.json"), "{"),
  ],
];

const accepted = {
  1: { candidates: 5, successful: 3, unavailable: 2 },
  2: { candidates: 13, successful: 5, unavailable: 8 },
} as const;

for (const schemaVersion of [1, 2] as const) {
  describe(`Docs attestation schemaVersion ${schemaVersion}`, () => {
    it("accepts a complete snapshot", () => {
      using(schemaVersion, (docs) =>
        expect(verifyDocsConsumption(docs.root)).toMatchObject({
          schemaVersion,
          ...accepted[schemaVersion],
          artifacts: 4,
          engineProvenance: "attested",
        })
      );
    });

    it("refuses preview binary bytes that changed after attestation", () => {
      using(schemaVersion, (docs) => {
        const changed = Buffer.concat([
          readFileSync(join(docs.root, docs.preview.imagePath)),
          Buffer.from("x"),
        ]);
        writeFileSync(join(docs.root, docs.preview.imagePath), changed);
        expect(() => verifyDocsConsumption(docs.root)).toThrow(
          /Corrupt article preview binary/
        );
      });
    });

    it.each(tampering)("refuses %s with %s", (_name, code, tamper) => {
      using(schemaVersion, (docs) => {
        tamper(docs);
        expect(errorFrom(() => verifyDocsConsumption(docs.root)).code).toBe(
          code
        );
      });
    });
  });
}

describe("unavailable candidates while v1 and v2 producers overlap", () => {
  it("accepts every v2 failure under a schemaVersion 1 attestation", () => {
    using(1, (docs) => {
      const known = unavailableV2.map((entry) => ({
        ...entry,
        futureField: undefined,
      }));
      docs.setUnavailable([...unavailableV1, ...known]);
      expect(verifyDocsConsumption(docs.root)).toMatchObject({
        schemaVersion: 1,
      });
    });
  });

  it("ignores unknown keys only when the attestation is schemaVersion 2", () => {
    const entry = { ...unavailableV1[0], futureField: "not consumed here" };
    using(2, (docs) => {
      docs.setUnavailable([entry]);
      expect(() => verifyDocsConsumption(docs.root)).not.toThrow();
    });
    using(1, (docs) => {
      docs.setUnavailable([entry]);
      expect(errorFrom(() => verifyDocsConsumption(docs.root)).code).toBe(
        "unavailable-candidate-invalid"
      );
    });
  });
});

describe("Engine provenance", () => {
  const engines: [string, unknown][] = [
    ["absent", undefined],
    ["without runId", { revision: "a".repeat(40) }],
    ["without revision", { runId: "123" }],
    ["with another revision format", { revision: "v2.0.0", runId: "123" }],
    ["of another type", "engine"],
  ];

  it.each(engines)("is reported, not required, in v2 when %s", (_, engine) => {
    using(2, (docs) => {
      docs.marker["engine"] = engine;
      docs.save();
      expect(verifyDocsConsumption(docs.root)).toMatchObject({
        engineProvenance: "unattested",
      });
    });
  });

  it.each(engines)("is still required in v1 when %s", (_, engine) => {
    using(1, (docs) => {
      docs.marker["engine"] = engine;
      docs.save();
      expect(errorFrom(() => verifyDocsConsumption(docs.root)).code).toBe(
        "engine-provenance-invalid"
      );
    });
  });

  it("does not excuse changed bytes when v2 leaves it out", () => {
    using(2, (docs) => {
      delete docs.marker["engine"];
      docs.save();
      docs.write("derived/external-links.json", recordsV1);
      expect(errorFrom(() => verifyDocsConsumption(docs.root)).code).toBe(
        "artifact-bytes-mismatch"
      );
    });
  });
});

describe("Docs attestation versions this Site does not know", () => {
  it.each([[undefined], [null], [0], ["2"], [1.5], [3]])(
    "refuses schemaVersion %j without blaming the canonical content",
    (schemaVersion) => {
      using(schemaVersion, (docs) => {
        const error = errorFrom(() => verifyDocsConsumption(docs.root));
        expect(error.code).toBe("unsupported-schema-version");
        expect(error.message).toMatch(/supports 1 and 2/);
      });
    }
  );
});
