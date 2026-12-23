"""blender -b --factory-startup --python-exit-code 1 -P assets/fish2/build_clownfish.py
The clownfish keeps its first builder and library (assets/fish, only read here). Changed: its species file (species/clownfish.py
in this folder) and the eye, which is the smooth ball of this folder's library."""

import sys, os, importlib.util, types

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
OLD = os.path.join(os.path.dirname(HERE), 'fish')


def load(name, path):
    s = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(s)
    sys.modules[name] = m
    s.loader.exec_module(m)
    return m


new = load('fishlib2', os.path.join(HERE, 'fishlib.py'))
fl = load('fishlib', os.path.join(OLD, 'fishlib.py'))


class Eye(new.Eye):
    def __init__(e, body, side):
        super().__init__(body, side)
        e.E = e.pivot  # build.py writes e.E to the JSON: the point the eye turns about

    def patch(e):
        return super().patch()


fl.Eye = Eye


class Body(fl.Body):
    def patch(b):
        """The end of the body lies on the tail fin: there it takes the fin's id, flex and light and faces sideways like the fin."""
        p = super().patch()
        s = b.s0
        w = new.smooth(0.975, 1.045, s)
        q = new.Patch('body', p.P, p.us, p.vs, p.colour, p.ref, wrap=True, P_mesh=p.P_mesh, level=w)
        build = q.build

        def built(out):
            build(out)
            new.join_tail(q, b, b.caudal)
            return q

        q.build = built
        return q


fl.Body = Body
sys.modules['species'] = types.ModuleType('species')
load('species.clownfish', os.path.join(HERE, 'species/clownfish.py'))
main = os.path.join(OLD, 'build.py')
sys.argv = [*sys.argv[:1], '--', 'clownfish']
exec(compile(open(main).read(), main, 'exec'), dict(__name__='__main__', __file__=main))
