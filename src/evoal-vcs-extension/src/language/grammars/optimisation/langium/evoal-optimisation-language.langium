grammar OptimisationLanguage
import '../../base/langium/evoal-base-language'
import '../../base/langium/types-types'

entry OptimisationModelRule returns OptimisationModule:
    (imports+=ImportRule )* "module" name=QualifiedName  "{" (problem=ProblemRule )? (algorithm=AlgorithmInstanceRule )? "}"  
;

interface OptimisationModule {
    imports: Import[]
    problem: ProblemInstance
    algorithm: AlgorithmInstance
    name: string
}

interface ProblemInstance {
    definition: @ClassDefinition
    name: string
    searchSpace: TypeDefinitionReference[]
    optimisationFunction: Instance
    optimisationSpace: OptimisationGoal[]
    documentation: List
}

interface OptimisationGoal {}
interface MaximiseGoal{ data: TypeDefinitionReference }
interface MinimiseGoal{ data: TypeDefinitionReference }
interface TargetGoal{ data: TypeDefinitionReference value: Literal }

interface AlgorithmInstance {
    definition: @ClassDefinition
    problem: @ProblemInstance
    attributes: Attribute[]
    documentation: List
}

ProblemRule returns ProblemInstance:
    "specify" definition=[ClassDefinition:QualifiedName ] name=StringOrId  "{" 'search' 'for' searchSpace+=TypeDefinitionReferenceRule  (',' searchSpace+=TypeDefinitionReferenceRule  )* 'map' 'with' optimisationFunction=InstanceLiteralRule  'and' optimisationSpace+=OptimisationGoalRule  (',' optimisationSpace+=OptimisationGoalRule  )* ("document" documentation=ListRule  '.' )? "}"  
;

OptimisationGoalRule returns OptimisationGoal:
    MaximiseGoalRule | MinimiseGoalRule | TargetGoalRule 
;

MaximiseGoalRule returns MaximiseGoal:
    'maximise' data=TypeDefinitionReferenceRule   
;

MinimiseGoalRule returns MinimiseGoal:
    'minimise' data=TypeDefinitionReferenceRule   
;

TargetGoalRule returns TargetGoal:
    'optimise' data=TypeDefinitionReferenceRule  'towards' value=LiteralRule   
;

AlgorithmInstanceRule returns AlgorithmInstance:
    "configure" definition=[ClassDefinition:QualifiedName ] "for" problem=[ProblemInstance:QualifiedName ] "{" attributes+=AttributeRule * ("document" ":=" documentation=ListRule  ';' )? "}"  
;

