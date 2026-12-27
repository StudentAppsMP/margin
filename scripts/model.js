// Where the English model comes from, and what each of its files must look like.
export const MODEL = 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06/resolve/572aaf4e2e0c603c3fc2a574d096e755a178faa1/';
export const FILES = { 'encoder.onnx': 'd4881c57449d581e0770fd53fa66c2fdc6cd167d92ece7c715e603defc96d9d4', 'decoder.onnx': '455ba38466fce8d5a57e7db68a323b684079ca4d9e1dd93a740d9b2429aae3b1', 'joiner.onnx': 'd406f616736350e2a7df3e39398b78eb2fc1a2ca6973a19d3853fa3227e25b52', 'tokens.txt': '396dbeb5f4858875690716084f54e90d339679d0ba3e6b5b584f3d7589254d2d' };
// What tells voices apart in a meeting: one model hears when somebody else speaks, the other describes a voice. Pyannote segmentation 3.0 (MIT) and 3D-Speaker CAM++ (Apache-2.0), both as published for sherpa-onnx.
export const VOICES = {
  turns: { url: 'https://huggingface.co/csukuangfj/sherpa-onnx-pyannote-segmentation-3-0/resolve/9403a6902bb58e3d5ae8c7e77c3422de279db2e0/model.int8.onnx', sha: 'd582f4b4c6b48205de7e0643c57df0df5615a3c176189be3fc461e9d18827b5d' },
  print: { url: 'https://huggingface.co/csukuangfj/speaker-embedding-models/resolve/7829dca2f727a909e19d85983779c16db91a8f98/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx', sha: '53cab20ba8f2eb2f6e2d89ecc18e88ef3222169b61b4419cbc13666744a4574b' },
};
