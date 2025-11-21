
type AddOrSubtractOperator = AddOrSubtractOperator_Add | AddOrSubtractOperator_Subtract;
type AddOrSubtractOperator_Add = '+';
type AddOrSubtractOperator_Subtract = '-';

type MultiplyDivideModuloOperator = MultiplyDivideModuloOperator_Multiply | MultiplyDivideModuloOperator_Divide | MultiplyDivideModuloOperator_Modulo;
type MultiplyDivideModuloOperator_Multiply = '*';
type MultiplyDivideModuloOperator_Divide = '/';
type MultiplyDivideModuloOperator_Modulo = '%';

type ComparisonOperator = '>' | '>=' | '=' | '!=' | '<=' | '<';

type Factor = Factor_Yotta | Factor_Zetta | Factor_Exa | Factor_Peta | Factor_Tera | Factor_Giga | Factor_Mega | Factor_Kilo | Factor_Hecto | Factor_Deka | Factor_None | Factor_Deci | Factor_Centi | Factor_Milli | Factor_Micro | Factor_Nano | Factor_Piko | Factor_Femto | Factor_Atto | Factor_Zepto | Factor_Yocto;
type Factor_Yotta = 'Y';
type Factor_Zetta = 'Z';
type Factor_Exa = 'E';
type Factor_Peta = 'P';
type Factor_Tera = 'T';
type Factor_Giga = 'G';
type Factor_Mega = 'M';
type Factor_Kilo = 'k';
type Factor_Hecto = 'h';
type Factor_Deka = 'da';
type Factor_None = 'N';
type Factor_Deci = 'd';
type Factor_Centi = 'c';
type Factor_Milli = 'm';
type Factor_Micro = 'µ';
type Factor_Nano = 'n';
type Factor_Piko = 'p';
type Factor_Femto = 'f';
type Factor_Atto = 'a';
type Factor_Zepto = 'z';
type Factor_Yocto = 'y';

interface Expression {
}

interface OrExpression extends Expression {
	subExpressions: XorExpression[]
}

interface XorExpression {
	subExpressions: AndExpression[]
}

interface AndExpression {
	subExpressions: NotExpression[]
}

interface NotExpression {
	negated: boolean
	operand: ComparisonExpression
}

interface ComparisonExpression {
	leftOperand: AddOrSubtractExpression
	comparison: PartialComparisonExpression[]
}

interface AddOrSubtractExpression {
	leftOperand: MultiplyDivideModuloExpression
	operators: AddOrSubtractOperator[]
	operands: MultiplyDivideModuloExpression[]
}

interface MultiplyDivideModuloExpression {
	leftOperand: PowerOfExpression
	operators: MultiplyDivideModuloOperator[]
	operands: PowerOfExpression[]
}

interface PowerOfExpression {
	leftOperand: UnaryAddOrSubtractExpression
	rightOperand?: PowerOfExpression
}

interface UnaryAddOrSubtractExpression {
	operators: AddOrSubtractOperator[]
	subExpression: Value
}

interface Value {
}

interface PartialComparisonExpression {
	operator: ComparisonOperator
	subExpression: AddOrSubtractExpression
}

interface List extends Value {
	values: Value[]
}

interface Parantheses extends Value {
	subExpression: Expression
}

interface Call extends Value {
	function: FunctionName
	parameters: Expression[]
}

interface FunctionName {
}

interface ValueReference extends Value {
}

interface ConstantReference extends ValueReference {
	definition: @ConstantDefinition
}

interface ConstantDefinition {
	^type: Type
	name: string
	value: Expression
}

interface Type {
}

interface Literal extends Value {
}

interface Instance extends Literal {
	definition: @TypeDefinition
	attributes: Attribute[]
}

interface TypeDefinition extends Definition {
	constraints: Instance[]
	attributes: AttributeDefinition[]
	superType?: @TypeDefinition
	abstract: boolean
}

interface Definition {
	name?: string
}

interface AttributeDefinition {
	constraints: Instance[]
	^type: Type
	name: string
	initialisation?: Expression
}

interface Attribute {
	definition: @AttributeDefinition
	value?: Expression
}

interface NumberLiteral extends Literal {
	factor: Factor
}

interface RealLiteral extends NumberLiteral {
	literal: number
}

interface IntegerLiteral extends NumberLiteral {
	literal: number
}

interface StringLiteral extends Literal {
	value: string
}

interface BooleanLiteral extends Literal {
	value: boolean
}

interface LiteralType extends Type {
}

interface InstanceType extends Type {
	definition: @TypeDefinition
}

interface StringType extends LiteralType {
}

interface ExpressionType extends Type {
}

interface IntType extends LiteralType {
}

interface RealType extends LiteralType {
}

interface BooleanType extends LiteralType {
}

interface VoidType extends Type {
}

interface DataType extends Type {
}

interface ArrayType extends Type {
	elements: Type
}

interface FunctionDefinition {
	name: string
	^type: Type
	parameters: Parameter[]
}

interface Parameter {
	name: string
	^type: Type
}

interface Import {
	language: string
	importedNamespace: string
}

interface DefinedFunctionName extends FunctionName {
	definition: @FunctionDefinition
}

interface DataDescription extends Definition {
	constraints: Expression[]
	constraints2: Instance[]
}

interface DataTypeDefinition {
  constraints2:Instance[]
  scale:ScaleType
  constraints:Expression[]
  name:string
  description:string

}
interface UntypedBaseDataDescription extends DataDescription {
    scale: ScaleType
    representation: RepresentationType
}
interface TypedBaseDataDescription extends DataDescription {
  type: @DataTypeDefinition
  representation: RepresentationType
}
interface StructuredDataDescription extends DataDescription {
    type: @TypeDefinition
}
interface DataReference {
    definition: @DataDescription
}
interface SelfReference {}

interface DataDescriptionModule {
    name:string
    imports: Import[]
    types: DataTypeDefinition[]
    descriptions: DataDescription[]
    constraints: Expression[]
}

type ScaleType = ScaleType_Nominal | ScaleType_Ordinal | ScaleType_Cardinal | ScaleType_Quotient;
type ScaleType_Nominal = "nominal";
type ScaleType_Ordinal = "ordinal";
type ScaleType_Cardinal = "cardinal";
type ScaleType_Quotient = "quotient";

type RepresentationType = RepresentationType_Real | RepresentationType_Integer | RepresentationType_Boolean | RepresentationType_String;
type RepresentationType_Real = "real";
type RepresentationType_Integer = "integer";
type RepresentationType_String = "string";
type RepresentationType_Boolean = "boolean";

interface ProblemInstance {
    definition: @TypeDefinition
    name: string
    attributes: Attribute[]
    documentation: List
}

interface AlgorithmInstance {
    definition: @TypeDefinition
    problem: @ProblemInstance
    attributes: Attribute[]
    documentation: List
}

interface OptimisationModule {
    imports: Import[]
    problem: ProblemInstance
    algorithm: AlgorithmInstance
    name: string
}

interface PipelineDefinition {
    name:string
    steps: Step[]

}

interface Step {
    instance: Instance
    reads: DataReference[]
    writes: DataReference[]

}

interface Statement {}

interface ForStatement extends Statement {
    name: string
    range: Range
    statements: Statement[]
}
interface ApplyStatement extends Statement {
    file: string
    count: Literal
    pipelines: Literal[]
}

interface VariableReference {
    loop: @ForStatement
}

interface GeneratorModule {
    imports: Import[]
    name: string
    pipelines: PipelineDefinition[]
    statements: Statement[]
}

interface PipelineDefinitionReference {
    pipeline: @PipelineDefinition
}

interface Range {}

interface LiteralRange extends Range {
    elements:Literal[]
}

interface CounterRange extends Range {
    start:IntegerLiteral
    end: IntegerLiteral
}

interface SurrogateDefinition {
    name: string
    inputs: @DataDescription[]
    outputs: @DataDescription[]
    layers: SurrogateLayerDefinition[]
}
interface SurrogateLayerDefinition {
    name: string
    functions: PartialSurrogateFunctionDefinition[]
}
interface PartialSurrogateFunctionDefinition {
    definition: @TypeDefinition
    inputs: @DataDescription[]
    outputs: @DataDescription[]
    attributes: Attribute[]
}
interface PredictStatement {
    surrogate: @SurrogateDefinition
    trainingData: string
    statements: CallStatement[]
    modelFilename: string
}
interface BlockStatement extends Statement {
    statements: Statement[]
}
interface CallStatement {
    call: Call
}
interface MachineLearningModule {
    imports: Import[]
    name: string
    definitions: SurrogateDefinition[]
    statements: Statement[]
}