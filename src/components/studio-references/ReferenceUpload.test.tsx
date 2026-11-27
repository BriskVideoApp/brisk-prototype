import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { videoError } from "./reference-video";
import { ReferenceUpload } from "./ReferenceUpload";
import type { ReferenceNote } from "./useStudioReferences";

const api = vi.hoisted(() => ({ upload: vi.fn(), analyse: vi.fn(), list: vi.fn(), remove: vi.fn() }));
vi.mock("@/components/prototype-state/PrototypeStateContext", () => ({
  usePrototypeState: () => ({ withReferenceClient: (run: (client: object) => unknown) => run({}), referenceCommand: api.list }),
}));
vi.mock("./reference-video", async importOriginal => ({
  ...await importOriginal<typeof import("./reference-video")>(), uploadVideo: api.upload, analyseVideo: api.analyse, removeVideo: api.remove,
}));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const file = new File(["test"], "Example.webm", { type: "video/webm" });
function selectFile() {
  fireEvent.change(screen.getByLabelText("Choose a reference video"), {target: {files: [file]}});
}

it("uploads and registers the reference before analysis, then saves the analysis and opens the result without sending the file again", async () => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  let finishUpload!: (url: string) => void;
  let finishAnalysis!: (notes: ReferenceNote[]) => void;
  api.upload.mockReturnValue(new Promise<string>(resolve => { finishUpload = resolve; }));
  api.analyse.mockReturnValue(new Promise<ReferenceNote[]>(resolve => { finishAnalysis = resolve; }));
  const url = "https://example.test/video";
  api.list.mockResolvedValue([{id:"ref", revision:1, title:"Example", url, notes:[], featured:false}]);
  const onReviewed = vi.fn();
  const save = vi.fn().mockResolvedValue(undefined);
  render(<ReferenceUpload studio="studio" save={save} onReviewed={onReviewed} onAnalysing={vi.fn()} />);
  const picker = vi.spyOn(screen.getByLabelText("Choose a reference video"), "click");
  fireEvent.click(screen.getByRole("button", {name:"Upload video"}));
  expect(picker).toHaveBeenCalledOnce();
  selectFile();
  expect(screen.getByRole("status").textContent).toBe("Uploading video…");
  expect(api.analyse).not.toHaveBeenCalled();
  await act(async () => finishUpload(url));
  expect(save).toHaveBeenCalledWith("import", {url,title:"Example"});
  expect(api.analyse).toHaveBeenCalledOnce();
  expect(screen.getByRole("status").textContent).toBe("Analysing video…");
  expect(screen.queryByRole("button", {name:"Upload video"})).toBeNull();
  expect(screen.queryByLabelText("Title")).toBeNull();
  await act(async () => finishAnalysis([{aspect:"Visual style",note:"Warm light",moments:[]}]));
  expect(save).toHaveBeenLastCalledWith("update", expect.objectContaining({
    id:"ref", revision:1, url, notes:[{aspect:"Visual style",note:"Warm light",moments:[]}],
  }));
  expect(onReviewed).toHaveBeenCalledWith("ref");
  await act(async () => {});
  expect(api.upload).toHaveBeenCalledOnce();
});

it("stops before registering or analysing when the upload fails", async () => {
  api.upload.mockRejectedValue(new Error("Upload failed"));
  const onReviewed = vi.fn();
  const save = vi.fn();
  render(<ReferenceUpload studio="studio" save={save} onReviewed={onReviewed} onAnalysing={vi.fn()} />);
  selectFile();
  expect((await screen.findByRole("alert")).textContent).toBe("Upload failed");
  expect(save).not.toHaveBeenCalled();
  expect(api.analyse).not.toHaveBeenCalled();
});

it.each([
  [61 * 1024 * 1024, ""],
  [200 * 1024 * 1024, ""],
  [200 * 1024 * 1024 + 1, "This video exceeds the 200 MB limit. Choose a smaller video or add a link."],
  [0, "This video file is empty. Choose another video."],
])("validates a reference video of %i bytes", (size, message) => {
  const video = new File([], "Reference.mp4", {type: "video/mp4"});
  Object.defineProperty(video, "size", {value: size});
  expect(videoError(video)).toBe(message);
});
