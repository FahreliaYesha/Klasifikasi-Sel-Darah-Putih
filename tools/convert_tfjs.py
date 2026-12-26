"""Convert the project's Keras 3 models to browser-compatible TFJS layers models."""
import json
import shutil
import sys
import tempfile
import types
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def make_compatible_keras(source: Path, destination: Path) -> None:
    with zipfile.ZipFile(source, 'r') as original, zipfile.ZipFile(destination, 'w', zipfile.ZIP_DEFLATED) as patched:
        for item in original.infolist():
            content = original.read(item.filename)
            if item.filename == 'config.json':
                config = json.loads(content)
                for layer in config['config']['layers']:
                    layer.get('config', {}).pop('quantization_config', None)
                content = json.dumps(config).encode('utf-8')
            patched.writestr(item, content)


def convert(source: Path, destination: Path, quantization_bytes: int | None = None) -> None:
    import keras

    class Dense(keras.layers.Dense):
        @classmethod
        def from_config(cls, config):
            config.pop('quantization_config', None)
            return super().from_config(config)

    with tempfile.TemporaryDirectory() as temp:
        temp_path = Path(temp)
        compatible = temp_path / source.name
        make_compatible_keras(source, compatible)
        model = keras.models.load_model(compatible, compile=False, custom_objects={'Dense': Dense})
        h5_path = temp_path / f'{source.stem}.h5'
        model.save(h5_path)

        # tensorflowjs 4.22 imports optional converters eagerly. TFDF is not
        # needed for this Keras conversion, so avoid requiring its old binary.
        sys.modules.setdefault('tensorflow_decision_forests', types.ModuleType('tensorflow_decision_forests'))
        from tensorflowjs.converters.converter import convert as tfjs_convert
        destination.mkdir(parents=True, exist_ok=True)
        args = ['--input_format', 'keras', '--output_format', 'tfjs_layers_model']
        if quantization_bytes in (1, 2):
            args.extend(['--quantization_bytes', str(quantization_bytes)])
        args.extend([str(h5_path), str(destination)])
        tfjs_convert(args)
        normalize_tfjs_json(destination / 'model.json')


def normalize_tfjs_json(path: Path) -> None:
    """Normalize Keras 3 topology details expected by TFJS LayersModel."""
    document = json.loads(path.read_text(encoding='utf-8'))
    config = document['modelTopology']['model_config']['config']
    for key in ('input_layers', 'output_layers'):
        value = config.get(key)
        if value and isinstance(value[0], str):
            config[key] = [value]
    for layer in config['layers']:
        layer_config = layer.get('config', {})
        if 'batch_shape' in layer_config:
            layer_config['batchInputShape'] = layer_config.pop('batch_shape')
        dtype = layer_config.get('dtype')
        if isinstance(dtype, dict):
            layer_config['dtype'] = dtype.get('config', {}).get('name', 'float32')
        layer_config.pop('quantization_config', None)
        normalized_nodes = []
        for node in layer.get('inbound_nodes', []):
            if isinstance(node, dict):
                normalized_nodes.append(list(keras_tensor_inputs(node.get('args', []))))
            else:
                normalized_nodes.append(node)
        layer['inbound_nodes'] = normalized_nodes
    normalize_depthwise_weight_names(document)
    path.write_text(json.dumps(document, separators=(',', ':')), encoding='utf-8')


def normalize_depthwise_weight_names(document: dict) -> int:
    depthwise_layers = {
        layer['name'] for layer in document['modelTopology']['model_config']['config']['layers']
        if layer['class_name'] == 'DepthwiseConv2D'
    }
    changed = 0
    for group in document['weightsManifest']:
        for weight in group['weights']:
            layer_name, _, variable_name = weight['name'].rpartition('/')
            if layer_name in depthwise_layers and variable_name == 'kernel':
                weight['name'] = f'{layer_name}/depthwise_kernel'
                changed += 1
    return changed


def keras_tensor_inputs(value):
    """Find inputs inside nested Keras 3 args (notably Add([left, right]))."""
    if isinstance(value, list):
        for item in value:
            yield from keras_tensor_inputs(item)
    elif isinstance(value, dict):
        if value.get('class_name') == '__keras_tensor__':
            name, node_index, tensor_index = value['config']['keras_history']
            yield [name, node_index, tensor_index, {}]
        else:
            for item in value.values():
                yield from keras_tensor_inputs(item)


def repair_inbound_nodes(source: Path, destination: Path) -> int:
    """Repair a converted manifest without changing its trained weight shards."""
    with zipfile.ZipFile(source) as archive:
        original = json.loads(archive.read('config.json'))
    expected = {
        layer['name']: [list(keras_tensor_inputs(node.get('args', []))) for node in layer.get('inbound_nodes', [])]
        for layer in original['config']['layers']
    }
    document = json.loads(destination.read_text(encoding='utf-8'))
    changed = 0
    for layer in document['modelTopology']['model_config']['config']['layers']:
        nodes = expected.get(layer['name'])
        if nodes is not None and layer.get('inbound_nodes') != nodes:
            layer['inbound_nodes'] = nodes
            changed += 1
    changed += normalize_depthwise_weight_names(document)
    if changed:
        destination.write_text(json.dumps(document, separators=(',', ':')), encoding='utf-8')
    return changed


if __name__ == '__main__':
    targets = [
        (ROOT / 'models/cnn.keras', ROOT / 'laravel/public/models/cnn'),
        (ROOT / 'models/mobilenetv2.keras', ROOT / 'laravel/public/models/mobilenetv2'),
    ]
    if '--repair-inbound' in sys.argv:
        for source, destination in targets:
            print(f'{source.name}: repaired {repair_inbound_nodes(source, destination / "model.json")} layers')
    else:
        for source, destination in targets:
            print(f'Converting {source.name}...')
            shutil.rmtree(destination, ignore_errors=True)
            convert(source, destination)
        print('TFJS conversion complete.')
